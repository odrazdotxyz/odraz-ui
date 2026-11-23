import { api, ApiError, send, toApiError, unwrap } from '@/api/client'
import { baseOf, joinPath, parentOf } from '@/lib/format'
import type { Entry } from './browse'

/** Where something goes: a folder on a drive of a connected server. */
export interface Target {
  acct: string
  drive: string
  dir: string
}

const at = (e: Pick<Entry, 'acct' | 'drive'>) => ({ acct: e.acct, drive: e.drive })

/** A name that cannot be a single file or folder name: empty, a slash, or the dot entries. */
export function badName(name: string): string | null {
  const n = name.trim()
  if (!n) return 'Give it a name.'
  if (/[/\\]/.test(n)) return 'A name cannot contain / or \\.'
  if (n === '.' || n === '..') return 'That is not a valid name.'
  return null
}

export async function createFolder(t: Target, name: string): Promise<void> {
  const bad = badName(name)
  if (bad) throw new Error(bad)
  await unwrap(api.POST('/api/v1/mkdir', { params: { query: { acct: t.acct, drive: t.drive, path: joinPath(t.dir, name.trim()) } } }))
}

export async function renameEntry(e: Entry, name: string): Promise<void> {
  const bad = badName(name)
  if (bad) throw new Error(bad)
  try {
    await unwrap(api.POST('/api/v1/move', { params: { query: { ...at(e), from: e.path, to: joinPath(parentOf(e.path), name.trim()) } } }))
  } catch (x) {
    if (x instanceof ApiError && x.code === 'exists') throw new Error(`“${name.trim()}” already exists here.`)
    throw x
  }
}

/**
 * Moves or copies entries into a folder, keeping their names. Across drives (and servers) the bytes go through the
 * gateway, which is slower and not atomic. Returns what could not be done, so one failure does not stop the rest.
 */
export async function moveOrCopy(kind: 'move' | 'copy', items: Entry[], dest: Target): Promise<{ done: number; failed: { name: string; message: string }[] }> {
  let done = 0
  const failed: { name: string; message: string }[] = []
  for (const e of items) {
    const to = joinPath(dest.dir, e.name)
    const sameDrive = e.acct === dest.acct && e.drive === dest.drive
    if (sameDrive && (to === e.path || (e.isDir && to.startsWith(e.path + '/')))) {
      failed.push({ name: e.name, message: e.isDir && to !== e.path ? 'A folder cannot go inside itself.' : 'It is already there.' })
      continue
    }
    try {
      await unwrap(
        api.POST(kind === 'move' ? '/api/v1/move' : '/api/v1/copy', {
          params: { query: { ...at(e), from: e.path, to, ...(sameDrive ? {} : { toAcct: dest.acct, toDrive: dest.drive }) } },
        }),
      )
      done++
    } catch (x) {
      failed.push({ name: e.name, message: x instanceof ApiError && x.code === 'exists' ? `Something named “${e.name}” is already there.` : (x as Error).message })
    }
  }
  return { done, failed }
}

export async function removeEntries(items: Entry[]): Promise<{ done: number; failed: { name: string; message: string }[] }> {
  let done = 0
  const failed: { name: string; message: string }[] = []
  for (const e of items) {
    try {
      await unwrap(api.DELETE('/api/v1/entry', { params: { query: { ...at(e), path: e.path, recursive: '1' } } }))
      done++
    } catch (x) {
      failed.push({ name: e.name, message: (x as Error).message })
    }
  }
  return { done, failed }
}

/**
 * Uploads one file as the raw request body (the gateway takes bytes, not multipart). XMLHttpRequest rather than
 * fetch because only it reports upload progress. Resolves, or rejects with an ApiError (code "exists" when the file
 * is there and `overwrite` was false).
 */
export function uploadFile(file: File, t: Target, overwrite: boolean, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const q = new URLSearchParams({ acct: t.acct, drive: t.drive, path: joinPath(t.dir, file.name), overwrite: overwrite ? '1' : '0' })
    const x = new XMLHttpRequest()
    x.open('PUT', `/api/v1/file?${q}`)
    x.setRequestHeader('X-Requested-With', 'odraz')
    x.upload.onprogress = (ev) => ev.lengthComputable && onProgress(ev.loaded / ev.total)
    x.onload = () => {
      if (x.status < 300) return resolve()
      let j: { error?: string; code?: string } = {}
      try {
        j = JSON.parse(x.responseText)
      } catch {
        /* not JSON */
      }
      reject(new ApiError(j.error ?? `upload failed (HTTP ${x.status})`, x.status, j.code))
    }
    x.onerror = () => reject(new Error('network error'))
    x.send(file)
  })
}

/** The first 128 KB of a file as text, for the preview (a Range request: big files are not downloaded). */
export async function readTextHead(e: Pick<Entry, 'acct' | 'drive' | 'path'>, url: string, limit = 131072): Promise<string> {
  const res = await fetch(url, { credentials: 'same-origin', headers: { Range: `bytes=0-${limit - 1}` } })
  if (!res.ok) throw await toApiError(res)
  return res.text()
}

export { baseOf }
