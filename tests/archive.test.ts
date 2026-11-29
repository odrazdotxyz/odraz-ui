import { describe, expect, it } from 'vitest'
import { archiveFolder, archivedIn, collectMedia, confirmArchive, confirmDelete, mediaKind, sameStorage, storageName, type ArchivedItem, type List, type Picked } from '@/lib/archive'
import { archiveThumbUrl } from '@/api/urls'

const item = (path: string, o: Partial<ArchivedItem> = {}): ArchivedItem => ({
  acct: 'oc', drive: 'p', id: path, originalPath: path, size: 10, kind: 'image', modTime: '2026-01-01T00:00:00Z', archivedAt: '2026-01-02T00:00:00Z',
  placeholder: false, rebuilt: false, target: { endpoint: 'https://s3', bucket: 'b', prefix: '' }, connected: true, onServer: false, ...o,
})
const picked = (path: string, o: Partial<Picked> = {}): Picked => ({ acct: 'oc', drive: 'p', path, name: path.slice(path.lastIndexOf('/') + 1), size: 5, ...o })

/** A drive as a map of folder to its entries ('name/' is a folder, 'name:size' a file). */
const drive = (tree: Record<string, string[]>): List => async (_a, _d, path) => {
  const names = tree[path]
  if (!names) throw new Error('offline')
  return {
    entries: names.map((n) => {
      const isDir = n.endsWith('/')
      const [name, size] = (isDir ? n.slice(0, -1) : n).split(':')
      return { name: name!, path: `${path === '/' ? '' : path}/${name}`, isDir, size: Number(size ?? 0) }
    }),
  }
}

describe('media', () => {
  it('knows media as the library does', () => {
    for (const e of ['jpg', 'JPEG', 'png', 'gif', 'webp', 'heic', 'heif', 'avif', 'bmp', 'tif', 'tiff']) expect(mediaKind(`a.${e}`), e).toBe('image')
    for (const e of ['mp4', 'MOV', 'm4v', 'mkv', 'webm', 'avi', '3gp']) expect(mediaKind(`a.${e}`), e).toBe('video')
    expect(mediaKind('noext', 'image/x-raw; q=1')).toBe('image')
    expect(mediaKind('a.txt', 'video/mp4')).toBe('video')
    for (const n of ['.jpg', 'a.txt', 'noext', 'constructor', 'a.constructor']) expect(mediaKind(n), n).toBeNull()
  })
})

describe('what a selection holds', () => {
  const tree = {
    '/Photos': ['a.jpg:100', 'other.txt:7', '.hidden.jpg:9', '.odraz/', 'Sub/'],
    '/Photos/Sub': ['b.mp4:200', 'Deeper/'],
    '/Photos/Sub/Deeper': ['c.png:300'],
  }
  it('collects every picture and video of picked folders', async () => {
    const got = await collectMedia([picked('/Photos', { isDir: true }), picked('/Photos/a.jpg', { size: 100 }), picked('/x.jpg')], drive(tree))
    expect(got.map((f) => [f.path, f.kind, f.size]).sort()).toEqual([['/Photos/Sub/Deeper/c.png', 'image', 300], ['/Photos/Sub/b.mp4', 'video', 200], ['/Photos/a.jpg', 'image', 100], ['/x.jpg', 'image', 5]])
    expect(got.every((f) => f.acct === 'oc' && f.drive === 'p')).toBe(true)
  })
  it('fails whole when a folder cannot be read', async () => {
    await expect(collectMedia([picked('/Photos', { isDir: true })], drive({ '/Photos': ['Gone/'] }))).rejects.toThrow('/Photos/Gone')
  })
})

describe('questions', () => {
  const file = (size: number) => ({ acct: 'oc', drive: 'p', path: '/a.jpg', name: 'a.jpg', size, kind: 'image' as const })
  it('says what archiving does and frees', () => {
    const q = confirmArchive([file(1048576), file(524288)], false)
    expect(q.title).toBe('Archive 2 items?')
    expect(q.ok).toBe('Archive')
    expect(q.message).toContain('removed from your server')
    expect(q.message).toContain("Frees up to 1.5 MB once your server's trash is emptied")
    expect(q.message).not.toContain('Other files')
    expect(confirmArchive([file(1)], true).title).toBe('Archive 1 item?')
    expect(confirmArchive([file(1)], true).message).toContain('Other files in the folder stay.')
  })
  it('warns about a delete by what is on the server', () => {
    expect(confirmDelete([item('/a.jpg', { onServer: true })])).toEqual({ title: 'Delete the backup of a.jpg?', message: 'It is removed from your storage. The file on your server stays.', ok: 'Delete backup' })
    expect(confirmDelete([item('/a.jpg')])).toEqual({ title: 'Delete a.jpg for good?', message: 'This is the only copy. It cannot be recovered.', ok: 'Delete for good' })
    const mixed = confirmDelete([item('/a.jpg'), item('/b.jpg'), item('/c.jpg', { onServer: true })])
    expect(mixed.title).toBe('Delete 3 items?')
    expect(mixed.message).toBe('2 of 3 are the only copy and cannot be recovered. For the others, the file on your server stays.')
    expect(mixed.ok).toBe('Delete for good')
    expect(confirmDelete([item('/a.jpg'), item('/b.jpg')]).message).toBe('2 of 2 are the only copy and cannot be recovered.')
    const backups = confirmDelete([item('/a.jpg', { onServer: true }), item('/b.jpg', { onServer: true })])
    expect(backups).toEqual({ title: 'Delete the backups of 2 items?', message: 'They are removed from your storage. The files on your server stay.', ok: 'Delete backups' })
  })
})

describe('the archive as folders', () => {
  const all = [item('/root.jpg'), item('/Photos/a.jpg'), item('/Photos/Sub/b.jpg'), item('/Photos2/c.jpg'), item('/Photos/d.jpg', { acct: 'nc', id: 'nc-d' })]
  it('builds folders from original paths', () => {
    const top = archiveFolder(all, null)
    expect(top.folders.map((f) => `${f.acct} ${f.path} ${f.name} ${f.count}`)).toEqual(['nc /Photos Photos 1', 'oc /Photos Photos 2', 'oc /Photos2 Photos2 1'])
    expect(top.items.map((i) => i.originalPath)).toEqual(['/root.jpg'])
    const at = archiveFolder(all, { acct: 'oc', drive: 'p', path: '/Photos' })
    expect(at.folders.map((f) => `${f.path} ${f.count}`)).toEqual(['/Photos/Sub 1'])
    expect(at.items.map((i) => i.originalPath)).toEqual(['/Photos/a.jpg'])
  })
  it('takes everything under picked folders', () => {
    const got = archivedIn(all, {
      items: [{ acct: 'oc', drive: 'p', id: '/Photos/a.jpg' }, { acct: 'oc', drive: 'p', id: '/root.jpg' }, { acct: 'oc', drive: 'p', id: 'gone' }],
      folders: [{ acct: 'oc', drive: 'p', path: '/Photos' }],
    })
    expect(got.map((i) => i.originalPath)).toEqual(['/root.jpg', '/Photos/a.jpg', '/Photos/Sub/b.jpg'])
    expect(archivedIn(all, { items: [], folders: [{ acct: 'nc', drive: 'p', path: '/' }] }).map((i) => i.id)).toEqual(['nc-d'])
  })
  it('compares storages', () => {
    const a = { endpoint: 'e', bucket: 'b', prefix: 'p' }
    expect(sameStorage(a, { ...a })).toBe(true)
    for (const k of ['endpoint', 'bucket', 'prefix'] as const) expect(sameStorage(a, { ...a, [k]: 'x' })).toBe(false)
    expect(storageName(a)).toBe('b/p')
    expect(storageName({ ...a, prefix: '' })).toBe('b')
  })
  it('addresses a thumbnail', () => {
    expect(archiveThumbUrl({ acct: 'oc', drive: 'p', id: 'a b' })).toBe('/api/v1/archive/thumb?acct=oc&drive=p&id=a+b')
  })
})
