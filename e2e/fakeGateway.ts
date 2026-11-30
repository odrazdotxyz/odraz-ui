import type { Page, Route } from '@playwright/test'

/**
 * A fake gateway for end-to-end tests: the same routes and JSON shapes as the real one (api/openapi.yaml), over an
 * in-memory file tree, installed with page.route so no server is needed. It is deliberately small: just what the UI
 * calls. The real gateway is exercised separately against real servers.
 */
type Node = { dir: boolean; size: number; mod: string; mime?: string; body?: string | Buffer }
type Storage = { endpoint: string; bucket: string; prefix: string; region?: string }
export type FakeItem = {
  acct: string; drive: string; id: string; originalPath: string; size: number; mime?: string; kind: 'image' | 'video'
  modTime: string; takenAt?: string; archivedAt: string; placeholder: boolean; rebuilt: boolean; target: Storage
  onServer: boolean; serverPath?: string; body: string | Buffer
}
type JobItem = { acct: string; drive: string; path?: string; id?: string; thumbnail?: string; keepsFile?: boolean; state: string; stage?: string; done: number; total: number; error?: string; code?: string; result?: unknown }
type Job = { id: string; kind: string; state: string; created: string; items: JobItem[]; session: number }
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
export const STORAGE = { endpoint: 'https://s3.test', bucket: 'my-photos', prefix: '' }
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
  /** What the fake's one drive per server is. */
  driveKind?: 'personal' | 'project'
  /** Archive jobs stay running until release(). */
  jobHold?: boolean
  /** Job items that fail, by path (archive) or id, with their error code. */
  failPaths?: Record<string, string>
  /** The drive listing is not answered until release(). */
  slowDrives?: boolean
  /** The secret key the storage accepts. */
  targetSecret?: string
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
  archive: FakeItem[] = []
  target: Storage | null = null
  /** The storages the drives' manifests name. */
  manifestTargets: (Storage & { acct: string; drive: string })[] = []
  jobs: Job[] = []
  /** Grows when a session ends: its jobs are not the next one's. */
  private session = 0
  held
  puts: Record<string, unknown>[] = []
  private ids = 0
  requests: { method: string; path: string; query: Record<string, string>; csrf: string | null }[] = []
  opts

  constructor(opts: FakeOptions = {}) {
    this.opts = { user: 'alice', token: 'right', targetSecret: 's3cret', ...opts }
    this.held = !!opts.jobHold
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
  put(acct: string, path: string, body: string | Buffer, mod = new Date().toISOString()) {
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
  /** Nextcloud calls every user's drive "personal"; OpenCloud gives each its own id. */
  driveId(acct: string) {
    return this.backends.find((x) => x.id === acct)?.vendor === 'opencloud' ? `${this.opts.user}-home` : 'personal'
  }
  private drive(acct: string) {
    const b = this.backends.find((x) => x.id === acct)!
    return { acct, vendor: b.vendor, id: this.driveId(acct), name: this.opts.user, kind: this.opts.driveKind ?? 'personal', readOnly: !!this.opts.readOnly, used: 1048576, total: 5368709120 }
  }

  // ---- the archive ----
  /** An item that is only in the storage; `o.onServer` also puts its file back on the server. */
  archived(acct: string, path: string, o: Partial<FakeItem> = {}): FakeItem {
    const body = o.body ?? `bytes of ${path}`
    const item: FakeItem = {
      acct, drive: this.driveId(acct), id: `id${++this.ids}`, originalPath: path, size: body.length, mime: mimeOf(path), kind: /\.(mp4|webm|mov)$/.test(path) ? 'video' : 'image',
      modTime: '2026-06-14T10:00:00Z', archivedAt: '2026-11-29T10:00:00Z', placeholder: false, rebuilt: false, target: { ...STORAGE }, onServer: false, body, ...o,
    }
    if (item.onServer) {
      item.serverPath ??= path
      this.put(acct, item.serverPath, body)
    }
    this.archive.push(item)
    return item
  }
  release() {
    this.held = false
    this.drivesGate?.()
  }
  private drivesGate: (() => void) | null = null
  private isThere(i: FakeItem) {
    return i.onServer && this.tree.get(`${i.acct}|${i.serverPath}`)?.body === i.body
  }
  private listed(i: FakeItem) {
    const { body: _, onServer: __, serverPath, ...rest } = i
    const t = this.target
    const connected = !!t && t.endpoint === i.target.endpoint && t.bucket === i.target.bucket && t.prefix === i.target.prefix
    return { ...rest, connected, onServer: this.isThere(i), ...(this.isThere(i) ? { serverPath } : {}) }
  }
  private process(job: Job, it: JobItem): void {
    const fail = (code: string, error: string) => void Object.assign(it, { state: 'failed', code, error })
    const asked = this.opts.failPaths?.[it.path ?? it.id ?? '']
    if (asked) return fail(asked, 'the storage refused it')
    const done = (result?: unknown) => void Object.assign(it, { state: 'done', result })
    if (job.kind === 'rescan') return done({ rebuilt: 2, orphans: [{ key: '/odraz/k/x/old.jpg', reason: 'there is no record of it in the target' }], problems: [] })
    if (job.kind === 'archive') {
      const node = this.tree.get(`${it.acct}|${it.path}`)
      if (!node) return fail('not_found', `${it.path}: not found`)
      const before = this.archive.find((x) => x.acct === it.acct && x.serverPath === it.path && this.isThere(x))
      this.tree.delete(`${it.acct}|${it.path}`)
      if (before) {
        before.onServer = false
        return done({ id: before.id })
      }
      return done({ id: this.archived(it.acct, it.path!, { body: node.body ?? '', target: { ...this.target! } }).id })
    }
    const item = this.archive.find((x) => x.acct === it.acct && x.id === it.id)
    if (!item) return fail('not_found', 'no such item')
    if (job.kind === 'restore') {
      let path = item.originalPath
      if (this.has(item.acct, path) && this.tree.get(`${item.acct}|${path}`)!.body !== item.body) path = path.replace(/(\.[^./]+)?$/, ' (restored)$1')
      this.put(item.acct, path, item.body)
      Object.assign(item, { onServer: true, serverPath: path })
      return done({ path, copyKept: true })
    }
    if (it.keepsFile && !this.isThere(item)) return fail('file_gone', 'the file is no longer on the drive, so this is the only copy')
    this.archive = this.archive.filter((x) => x !== item)
    return done()
  }
  private unfinished(job: Job) {
    return job.state !== 'done' && job.state !== 'cancelled'
  }
  private advance(job: Job) {
    if (!this.unfinished(job)) return
    const left = job.items.filter((i) => i.state === 'queued' || i.state === 'running')
    if (this.held) {
      job.state = 'running'
      Object.assign(left[0]!, { state: 'running', stage: 'uploading' })
      return
    }
    for (const it of left) this.process(job, it)
    job.state = 'done'
  }
  /** Stops the matching items of the session's unfinished jobs. */
  private cancel(match: (job: Job, it: JobItem) => boolean) {
    for (const job of this.jobs.filter((j) => j.session === this.session && this.unfinished(j))) {
      for (const it of job.items) if ((it.state === 'queued' || it.state === 'running') && match(job, it)) it.state = 'cancelled'
      if (!job.items.some((i) => i.state === 'queued' || i.state === 'running')) job.state = job.items.some((i) => i.state === 'cancelled') ? 'cancelled' : 'done'
    }
  }
  private archiveRoute(route: Route, path: string, q: Record<string, string>) {
    const req = route.request()
    const body = () => JSON.parse(req.postData() ?? '{}') as Record<string, unknown>
    const target = () => json(route, { configured: !!this.target, persistent: false, ...(this.target ?? {}) })
    if (path === '/api/v1/archive/target/check') return this.target ? target() : err(route, 409, 'no_target', 'no storage target is connected')
    if (path === '/api/v1/archive/target') {
      if (req.method() === 'DELETE') {
        this.target = null
        this.cancel(() => true) // the work was started for this storage
      }
      if (req.method() === 'PUT') {
        const b = body() as { endpoint?: string; bucket: string; prefix?: string; region?: string; secretAccessKey: string }
        this.puts.push(b as unknown as Record<string, unknown>)
        if (b.secretAccessKey !== this.opts.targetSecret) return err(route, 422, 'target_auth', 'the target refused the keys')
        const endpoint = !b.endpoint || b.endpoint.includes('://') ? (b.endpoint ?? '') : `https://${b.endpoint}`
        this.target = { endpoint, bucket: b.bucket, prefix: b.prefix ?? '', region: b.region ?? '' }
        this.cancel(() => true)
      }
      return target()
    }
    if (path === '/api/v1/archive/items') return json(route, { items: this.archive.filter((i) => this.connected.has(i.acct)).map((i) => this.listed(i)), problems: [], errors: {}, targets: this.manifestTargets, truncated: false })
    if (path === '/api/v1/archive/thumb') return route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL })
    const own = this.jobs.filter((j) => j.session === this.session)
    const shown = ({ session: _, ...job }: Job) => job
    if (path === '/api/v1/archive/jobs') {
      if (req.method() === 'GET') return json(route, { jobs: own.reverse().map(shown) })
      if (!this.target) return err(route, 409, 'no_target', 'no storage target is connected')
      const b = body() as unknown as { kind: string; items: JobItem[] }
      if (own.filter((j) => this.unfinished(j)).length >= 4) return err(route, 429, 'busy', 'jobs: too much unfinished work')
      const job: Job = { session: this.session, id: `job${this.jobs.length + 1}`, kind: b.kind, state: 'queued', created: '2026-11-29T10:00:00Z', items: b.items.map((i) => ({ ...i, state: 'queued', done: 0, total: 1 })) }
      this.jobs.push(job)
      return json(route, shown(job), 202)
    }
    const job = own.find((j) => path.endsWith(`/${j.id}`))
    if (!job) return err(route, 404, 'not_found', `no such job ${q.id ?? ''}`)
    if (req.method() === 'DELETE') this.cancel((j) => j === job)
    else this.advance(job)
    return json(route, shown(job))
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
      this.cancel((_, it) => it.acct === q.backend)
      if (!this.connected.size) this.session++
      return json(route, { ok: true })
    }
    if (this.connected.size === 0) return err(route, 401, 'auth', 'not signed in')

    if (path.startsWith('/api/v1/archive/')) return this.archiveRoute(route, path, q)
    if (path === '/api/v1/drives' && this.opts.slowDrives) await new Promise<void>((r) => { const prev = this.drivesGate; this.drivesGate = () => { this.opts.slowDrives = false; prev?.(); r() } })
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
