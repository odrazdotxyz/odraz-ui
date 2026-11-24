import type { Page, Route } from '@playwright/test'

/**
 * A fake gateway for end-to-end tests: the same routes and JSON shapes as the real one (api/openapi.yaml), over an
 * in-memory file tree, installed with page.route so no server is needed. It is deliberately small: just what the UI
 * calls. The real gateway is exercised separately against real servers.
 */
type Node = { dir: boolean; size: number; mod: string; mime?: string; body?: string }
export interface FakeOptions {
  /** Which backends exist; the first is connected when `signedIn`. */
  backends?: { id: string; vendor: 'opencloud' | 'nextcloud'; oidc?: boolean }[]
  signedIn?: boolean
  editor?: boolean
  /** Every drive read-only, as on a gateway started with -read-only. */
  readOnly?: boolean
  /** The credentials the fake accepts. */
  user?: string
  token?: string
  /** Extra files, by "acct/path". */
  files?: Record<string, string>
}

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const err = (route: Route, status: number, code: string, error: string) => json(route, { error, code }, status)
const MIME: Record<string, string> = { txt: 'text/plain', md: 'text/markdown', png: 'image/png', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }
const mimeOf = (name: string) => MIME[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream'
const parent = (p: string) => p.slice(0, p.lastIndexOf('/')) || '/'
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1)

export class FakeGateway {
  backends
  connected = new Set<string>()
  tree = new Map<string, Node>() // key: "acct|path"
  photos: { acct: string; drive: string; folder: string; hideInFiles: boolean }[] = []
  requests: { method: string; path: string; query: Record<string, string>; csrf: string | null }[] = []
  opts

  constructor(opts: FakeOptions = {}) {
    this.opts = { user: 'alice', token: 'right', ...opts }
    this.backends = opts.backends ?? [{ id: 'nextcloud', vendor: 'nextcloud' as const }]
    if (opts.signedIn) this.connected.add(this.backends[0]!.id)
    const now = '2026-11-23T10:00:00Z'
    for (const b of this.backends) {
      this.tree.set(`${b.id}|/`, { dir: true, size: 0, mod: now })
      this.mkdir(b.id, '/Documents')
      this.mkdir(b.id, '/.odraz')
      this.put(b.id, '/Welcome.md', 'hello', now)
      this.put(b.id, '/Documents/report.txt', 'quarterly report', now)
    }
    for (const [k, v] of Object.entries(opts.files ?? {})) {
      const [acct, ...rest] = k.split('/')
      this.put(acct!, '/' + rest.join('/'), v, now)
    }
  }

  mkdir(acct: string, path: string) {
    this.tree.set(`${acct}|${path}`, { dir: true, size: 0, mod: new Date().toISOString() })
  }
  put(acct: string, path: string, body: string, mod = new Date().toISOString()) {
    this.tree.set(`${acct}|${path}`, { dir: false, size: body.length, mod, mime: mimeOf(path), body })
  }
  has(acct: string, path: string) {
    return this.tree.has(`${acct}|${path}`)
  }
  names(acct: string, dir: string): string[] {
    return this.children(acct, dir).map(([p]) => base(p))
  }
  private children(acct: string, dir: string): [string, Node][] {
    return [...this.tree.entries()].filter(([k]) => k.startsWith(acct + '|') && k !== `${acct}|/`).map(([k, n]) => [k.slice(acct.length + 1), n] as [string, Node]).filter(([p]) => parent(p) === dir)
  }
  private drive(acct: string) {
    const b = this.backends.find((x) => x.id === acct)!
    return { acct, vendor: b.vendor, id: 'personal', name: this.opts.user, kind: 'personal', readOnly: !!this.opts.readOnly, used: 1048576, total: 5368709120 }
  }

  async install(page: Page) {
    await page.route(/\/(api\/v1|auth|editor)\//, (route) => this.handle(route))
  }

  private async handle(route: Route) {
    const req = route.request()
    const u = new URL(req.url())
    const q = Object.fromEntries(u.searchParams)
    const path = u.pathname
    this.requests.push({ method: req.method(), path, query: q, csrf: req.headers()['x-requested-with'] ?? null })
    const write = req.method() !== 'GET'
    if (write && req.headers()['x-requested-with'] !== 'odraz') return err(route, 403, 'permission', 'missing X-Requested-With header')

    if (path === '/api/v1/me') {
      return json(route, { authenticated: this.connected.size > 0, demo: false, backends: this.backends.map((b) => ({ id: b.id, vendor: b.vendor, connected: this.connected.has(b.id), oidc: !!b.oidc, demo: false, ...(this.connected.has(b.id) ? { user: this.opts.user, method: 'app-password' } : {}) })) })
    }
    if (path === '/auth/apptoken') {
      const b = JSON.parse(req.postData() ?? '{}') as { backend: string; username: string; token: string }
      if (b.username !== this.opts.user || b.token !== this.opts.token) return err(route, 401, 'auth', 'the server refused the credentials')
      this.connected.add(b.backend)
      return json(route, { ok: true })
    }
    if (path === '/auth/disconnect') {
      this.connected.delete(q.backend!)
      return json(route, { ok: true })
    }
    if (this.connected.size === 0) return err(route, 401, 'auth', 'not signed in')

    if (path === '/api/v1/drives') return json(route, { drives: [...this.connected].map((a) => this.drive(a)), errors: {} })
    if (path === '/api/v1/editor') return json(route, { configured: !!this.opts.editor, locked: true, url: 'http://office.test', secretSet: true, provider: 'onlyoffice', persistent: false })
    if (path === '/api/v1/photos/config') return json(route, { mappings: this.photos, problems: [], errors: {} })
    if (path === '/api/v1/photos/folder') {
      if (req.method() === 'PUT') this.photos.push({ acct: q.acct!, drive: q.drive!, folder: q.folder!, hideInFiles: q.hide === '1' })
      else this.photos = this.photos.filter((m) => m.acct !== q.acct)
      return json(route, { ok: true })
    }
    if (path === '/api/v1/photos') return json(route, { items: [], truncated: false, errors: {} })
    if (path === '/api/v1/avatar') return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"no picture","code":"not_found"}' })

    const acct = q.acct!
    const p = q.path
    if (path === '/api/v1/list') {
      const node = this.tree.get(`${acct}|${p}`)
      if (!node?.dir) return err(route, 404, 'not_found', `${p}: not found`)
      return json(route, { path: p, entries: this.children(acct, p!).map(([ep, n]) => ({ name: base(ep), path: ep, isDir: n.dir, size: n.size, modTime: n.mod, ...(n.dir ? {} : { mime: n.mime }) })) })
    }
    if (path === '/api/v1/mkdir') {
      this.mkdir(acct, p!)
      return json(route, { ok: true })
    }
    if (path === '/api/v1/file' && req.method() === 'PUT') {
      if (this.has(acct, p!) && q.overwrite !== '1') return err(route, 409, 'exists', `${p} already exists`)
      this.put(acct, p!, req.postData() ?? '')
      return json(route, { ok: true }, 201)
    }
    if (path === '/api/v1/file') {
      const n = this.tree.get(`${acct}|${p}`)
      return n && !n.dir ? route.fulfill({ status: 200, contentType: n.mime ?? 'text/plain', body: n.body ?? '' }) : err(route, 404, 'not_found', 'not found')
    }
    if (path === '/api/v1/move' || path === '/api/v1/copy') {
      const from = q.from!
      const to = q.to!
      const toAcct = q.toAcct ?? acct
      if (this.has(toAcct, to) && q.overwrite !== '1') return err(route, 409, 'exists', `${to} already exists`)
      for (const [k, n] of [...this.tree.entries()]) {
        const kp = k.slice(acct.length + 1)
        if (!k.startsWith(acct + '|') || !(kp === from || kp.startsWith(from + '/'))) continue
        this.tree.set(`${toAcct}|${to}${kp.slice(from.length)}`, { ...n })
        if (path === '/api/v1/move') this.tree.delete(k)
      }
      return json(route, { ok: true })
    }
    if (path === '/api/v1/entry') {
      for (const k of [...this.tree.keys()]) if (k.startsWith(acct + '|') && (k.slice(acct.length + 1) === p || k.slice(acct.length + 1).startsWith(p + '/'))) this.tree.delete(k)
      return json(route, { ok: true })
    }
    return err(route, 404, 'not_found', `the fake gateway does not know ${path}`)
  }
}
