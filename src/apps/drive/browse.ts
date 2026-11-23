import { api, unwrap } from '@/api/client'
import type { components } from '@/api/schema'
import { drivesOf, vendorName, type Category, type Drive } from '@/lib/groups'

/** One row of a listing: a file or folder with where it lives, or (isSpace) a whole team space. */
export type Entry = components['schemas']['Entry'] & {
  acct: string
  drive: string
  vendor: string
  isSpace?: boolean
  used?: number
}

export type Lister = (acct: string, drive: string, path: string) => Promise<{ path: string; entries: components['schemas']['Entry'][] }>

export const listFolder: Lister = async (acct, drive, path) => {
  const res = await unwrap(api.GET('/api/v1/list', { params: { query: { acct, drive, path } } }))
  return { path: res.path ?? path, entries: res.entries ?? [] }
}

export const byName = (a: { name: string; isDir?: boolean }, b: { name: string; isDir?: boolean }): number =>
  Number(!!b.isDir) - Number(!!a.isDir) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })

const tag = (es: components['schemas']['Entry'][], d: { acct: string; id: string; vendor: string }): Entry[] =>
  es.map((e) => ({ ...e, acct: d.acct, drive: d.id, vendor: d.vendor }) as Entry)

/**
 * The top level of Personal, Teams or Shared, merged across every connected server. Personal and Shared list the
 * root of each drive together; Teams lists the spaces themselves. A server that fails is reported and does not hide
 * the others.
 */
export async function loadCategory(cat: Category, drives: Drive[], list: Lister = listFolder): Promise<{ entries: Entry[]; errors: string[] }> {
  const ds = drivesOf(drives, cat)
  if (cat === 'teams') {
    const spaces: Entry[] = ds.map((d) => ({ name: d.name, path: '/', isDir: true, size: 0, isSpace: true, acct: d.acct, drive: d.id, vendor: d.vendor, used: d.used }))
    return { entries: spaces.sort(byName), errors: [] }
  }
  const settled = await Promise.allSettled(ds.map((d) => list(d.acct, d.id, '/').then((r) => tag(r.entries, d))))
  const errors: string[] = []
  settled.forEach((r, i) => {
    if (r.status === 'rejected' && (r.reason as { status?: number }).status !== 401) errors.push(`${vendorName(ds[i]!.vendor)}: ${(r.reason as Error).message}`)
  })
  let all = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  // Nextcloud also shows a team folder as a folder inside the user's own files. It already has its own entry under
  // Teams, so it is not listed twice.
  if (cat === 'personal') {
    all = all.filter((e) => !(e.isDir && e.vendor === 'nextcloud' && drives.some((d) => d.acct === e.acct && d.kind === 'project' && d.name === e.name)))
  }
  return { entries: all.sort(byName), errors }
}

/** Dot-folders are kept out of sight: /.odraz holds the Photos choice and thumbnails. "Show hidden" reveals them. */
export const isHidden = (e: Pick<Entry, 'name'>): boolean => e.name.startsWith('.')
