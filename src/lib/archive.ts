import type { components } from '@/api/schema'
import { baseOf, fmtSize, parentOf } from './format'

/** The rules of the archive pages that need no page: what a selection holds, what is asked, how folders are built. */
export type ArchivedItem = components['schemas']['ArchivedItem']
export type Storage = { endpoint: string; bucket: string; prefix: string }
export type MediaKind = 'image' | 'video'
export type MediaFile = { acct: string; drive: string; path: string; name: string; size: number; kind: MediaKind }
export type Picked = { acct: string; drive: string; path: string; name: string; size: number; isDir?: boolean; mime?: string }
export type List = (acct: string, drive: string, path: string) => Promise<{ entries: { name: string; path: string; size: number; isDir?: boolean; mime?: string }[] }>
export type FolderRef = { acct: string; drive: string; path: string }
export type ArchivedFolder = FolderRef & { name: string; count: number }
export type Question = { title: string; message: string; ok: string }

// The same lists as the library's (archive-companion, media.KindOf): what it would refuse is not sent.
const IMAGE = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'avif', 'bmp', 'tif', 'tiff'])
const VIDEO = new Set(['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', '3gp'])

export function mediaKind(name: string, mime?: string): MediaKind | null {
  const m = (mime ?? '').toLowerCase()
  if (m.startsWith('image/')) return 'image'
  if (m.startsWith('video/')) return 'video'
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return null
  const ext = name.slice(dot + 1).toLowerCase()
  return IMAGE.has(ext) ? 'image' : VIDEO.has(ext) ? 'video' : null
}

/**
 * Every picture and video of a selection: the picked files, and all those in the picked folders and their
 * subfolders, each once. Hidden files and folders are skipped. If any folder cannot be read, nothing is returned.
 */
export async function collectMedia(picked: Picked[], list: List): Promise<MediaFile[]> {
  const out = new Map<string, MediaFile>()
  const seen = new Set<string>()
  const add = (acct: string, drive: string, e: { name: string; path: string; size: number; mime?: string }) => {
    const kind = mediaKind(e.name, e.mime)
    if (kind) out.set(`${acct}|${drive}|${e.path}`, { acct, drive, path: e.path, name: e.name, size: e.size, kind })
  }
  const folders: FolderRef[] = []
  for (const p of picked) {
    if (p.isDir) folders.push(p)
    else add(p.acct, p.drive, p)
  }
  while (folders.length) {
    const { acct, drive, path } = folders.shift()!
    const key = `${acct}|${drive}|${path}`
    if (seen.has(key)) continue
    seen.add(key)
    let entries
    try {
      entries = (await list(acct, drive, path)).entries
    } catch (e) {
      throw new Error(`Nothing was archived: the folder ${path} could not be read (${(e as Error).message}).`)
    }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue
      if (e.isDir) folders.push({ acct, drive, path: e.path })
      else add(acct, drive, e)
    }
  }
  return [...out.values()]
}

const count = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`

export function confirmArchive(files: MediaFile[], hadFolder: boolean): Question {
  const size = fmtSize(files.reduce((sum, f) => sum + f.size, 0))
  const what = files.length === 1 ? `1 picture or video (${size}) is` : `${files.length} pictures and videos (${size}) are`
  return {
    title: `Archive ${count(files.length)}?`,
    message: `${what} copied to your storage, checked, and then removed from your server. Frees up to ${size} once your server's trash is emptied.${hadFolder ? ' Other files in the folder stay.' : ''}`,
    ok: 'Archive',
  }
}

/** What to ask before deleting. `items` must come from a list read just now: onServer decides the warning. */
export function confirmDelete(items: ArchivedItem[]): Question {
  const only = items.filter((i) => !i.onServer).length
  const one = items.length === 1 ? baseOf(items[0]!.originalPath) : null
  if (!only) {
    return one
      ? { title: `Delete the backup of ${one}?`, message: 'It is removed from your storage. The file on your server stays.', ok: 'Delete backup' }
      : { title: `Delete the backups of ${count(items.length)}?`, message: 'They are removed from your storage. The files on your server stay.', ok: 'Delete backups' }
  }
  if (one) return { title: `Delete ${one} for good?`, message: 'This is the only copy. It cannot be recovered.', ok: 'Delete for good' }
  const rest = only < items.length ? ' For the others, the file on your server stays.' : ''
  return { title: `Delete ${count(items.length)}?`, message: `${only} of ${items.length} are the only copy and cannot be recovered.${rest}`, ok: 'Delete for good' }
}

const under = (path: string, folder: string) => path.startsWith(folder === '/' ? '/' : `${folder}/`)

/** The folder `at` of the archive (null: the top of every drive), built from where the items came from. */
export function archiveFolder(items: ArchivedItem[], at: FolderRef | null): { folders: ArchivedFolder[]; items: ArchivedItem[] } {
  const folders = new Map<string, ArchivedFolder>()
  const here: ArchivedItem[] = []
  const root = at?.path ?? '/'
  for (const i of items) {
    if (at && (i.acct !== at.acct || i.drive !== at.drive || !under(i.originalPath, root))) continue
    if (parentOf(i.originalPath) === root) {
      here.push(i)
      continue
    }
    const prefix = root === '/' ? '' : root
    const name = i.originalPath.slice(prefix.length + 1).split('/')[0]!
    const path = `${prefix}/${name}`
    const key = `${i.acct}|${i.drive}|${path}`
    const f = folders.get(key)
    if (f) f.count++
    else folders.set(key, { acct: i.acct, drive: i.drive, path, name, count: 1 })
  }
  return { folders: [...folders.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || a.acct.localeCompare(b.acct)), items: here }
}

/** The picked items and everything under the picked folders, each once, in the order of `items`. */
export function archivedIn(items: ArchivedItem[], picked: { items: { acct: string; drive: string; id: string }[]; folders: FolderRef[] }): ArchivedItem[] {
  const ids = new Set(picked.items.map((i) => `${i.acct}|${i.drive}|${i.id}`))
  return items.filter(
    (i) => ids.has(`${i.acct}|${i.drive}|${i.id}`) || picked.folders.some((f) => f.acct === i.acct && f.drive === i.drive && under(i.originalPath, f.path)),
  )
}

export const sameStorage = (a: Storage, b: Storage): boolean => a.endpoint === b.endpoint && a.bucket === b.bucket && a.prefix === b.prefix
export const storageName = (s: Storage): string => (s.prefix ? `${s.bucket}/${s.prefix}` : s.bucket)
