import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { badName, createFolder, moveOrCopy, removeEntries, renameEntry, type Target } from '@/apps/drive/ops'
import type { Entry } from '@/apps/drive/browse'

const entry = (o: Partial<Entry>): Entry => ({ name: 'a.txt', path: '/docs/a.txt', isDir: false, size: 1, acct: 'oc', drive: 'p', vendor: 'opencloud', ...o }) as Entry

/** A fake gateway: records each request, answers with what `answer` returns for it. */
function fakeGateway(answer: (req: Request) => Response = () => new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } })) {
  const seen: { method: string; path: string; query: Record<string, string>; csrf: string | null }[] = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(new URL(String(input), 'http://gw.test'), init)
    const u = new URL(req.url)
    seen.push({ method: req.method, path: u.pathname, query: Object.fromEntries(u.searchParams), csrf: req.headers.get('X-Requested-With') })
    return answer(req)
  })
  return seen
}
const err = (status: number, code: string, msg = 'nope') => new Response(JSON.stringify({ error: msg, code }), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => vi.unstubAllGlobals())
afterEach(() => vi.unstubAllGlobals())

describe('names', () => {
  it('rejects names that cannot work', () => {
    expect(badName('')).toBeTruthy()
    expect(badName('  ')).toBeTruthy()
    expect(badName('a/b')).toBeTruthy()
    expect(badName('a\\b')).toBeTruthy()
    expect(badName('..')).toBeTruthy()
    expect(badName('résumé — v2.txt')).toBeNull()
  })
})

describe('operations', () => {
  it('creates a folder with the CSRF header', async () => {
    const seen = fakeGateway()
    await createFolder({ acct: 'oc', drive: 'p', dir: '/docs' }, ' new folder ')
    expect(seen).toEqual([{ method: 'POST', path: '/api/v1/mkdir', query: { acct: 'oc', drive: 'p', path: '/docs/new folder' }, csrf: 'odraz' }])
  })
  it('does not call the server for a bad name', async () => {
    const seen = fakeGateway()
    await expect(createFolder({ acct: 'oc', drive: 'p', dir: '/' }, 'a/b')).rejects.toThrow('/')
    expect(seen).toHaveLength(0)
  })
  it('renames inside the same folder and explains a clash', async () => {
    const seen = fakeGateway()
    await renameEntry(entry({}), 'b.txt')
    expect(seen[0]!.query).toMatchObject({ from: '/docs/a.txt', to: '/docs/b.txt' })
    fakeGateway(() => err(409, 'exists'))
    await expect(renameEntry(entry({}), 'b.txt')).rejects.toThrow('“b.txt” already exists here.')
  })
  it('moves within a drive with no target drive, and across drives with one', async () => {
    const seen = fakeGateway()
    const same: Target = { acct: 'oc', drive: 'p', dir: '/archive' }
    const other: Target = { acct: 'nc', drive: 'personal', dir: '/' }
    expect((await moveOrCopy('move', [entry({})], same)).done).toBe(1)
    expect((await moveOrCopy('copy', [entry({})], other)).done).toBe(1)
    expect(seen[0]).toMatchObject({ path: '/api/v1/move', query: { to: '/archive/a.txt' } })
    expect(seen[0]!.query.toAcct).toBeUndefined()
    expect(seen[1]).toMatchObject({ path: '/api/v1/copy', query: { to: '/a.txt', toAcct: 'nc', toDrive: 'personal' } })
  })
  it('refuses to put a folder inside itself or onto itself, without calling the server', async () => {
    const seen = fakeGateway()
    const folder = entry({ name: 'docs', path: '/docs', isDir: true })
    const r = await moveOrCopy('move', [folder], { acct: 'oc', drive: 'p', dir: '/docs/sub' })
    expect(r.failed[0]!.message).toMatch(/inside itself/)
    const s = await moveOrCopy('move', [entry({})], { acct: 'oc', drive: 'p', dir: '/docs' })
    expect(s.failed[0]!.message).toMatch(/already there/)
    expect(seen).toHaveLength(0)
  })
  it('keeps going after one item fails, and reports it', async () => {
    fakeGateway((req) => (new URL(req.url).searchParams.get('from') === '/docs/bad.txt' ? err(409, 'exists') : new Response('{"ok":true}')))
    const r = await moveOrCopy('copy', [entry({ name: 'bad.txt', path: '/docs/bad.txt' }), entry({ name: 'ok.txt', path: '/docs/ok.txt' })], { acct: 'oc', drive: 'p', dir: '/x' })
    expect(r.done).toBe(1)
    expect(r.failed).toEqual([{ name: 'bad.txt', message: 'Something named “bad.txt” is already there.' }])
  })
  it('deletes folders recursively', async () => {
    const seen = fakeGateway()
    const r = await removeEntries([entry({ isDir: true, path: '/docs', name: 'docs' })])
    expect(r.done).toBe(1)
    expect(seen[0]).toMatchObject({ method: 'DELETE', path: '/api/v1/entry', query: { path: '/docs', recursive: '1' } })
  })
})
