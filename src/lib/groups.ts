import type { components } from '@/api/schema'

export type Drive = components['schemas']['Drive']

/**
 * The three groups people understand. Drives from every connected server are merged into them:
 * Personal (your own files), Teams (shared spaces and team folders), Shared (shared with you, read-only).
 */
export type Category = 'personal' | 'teams' | 'shared'
export const CATEGORIES: { id: Category; label: string; kinds: Drive['kind'][] }[] = [
  { id: 'personal', label: 'Personal', kinds: ['personal'] },
  { id: 'teams', label: 'Teams', kinds: ['project'] },
  { id: 'shared', label: 'Shared', kinds: ['shared', 'other'] },
]

export const isCategory = (v: unknown): v is Category => CATEGORIES.some((c) => c.id === v)

export function categoryOfKind(kind: Drive['kind']): Category {
  return (CATEGORIES.find((c) => c.kinds.includes(kind)) ?? CATEGORIES[2]!).id
}

export const drivesOf = (drives: Drive[], cat: Category): Drive[] =>
  drives.filter((d) => CATEGORIES.find((c) => c.id === cat)!.kinds.includes(d.kind))

/** The one-line summary under a category in the side panel. */
export function categorySummary(drives: Drive[], cat: Category): string {
  const ds = drivesOf(drives, cat)
  if (!ds.length) return 'Nothing connected'
  if (cat === 'personal') return 'Your files'
  if (cat === 'teams') return `${ds.length} ${ds.length === 1 ? 'space' : 'spaces'}`
  return 'Shared with you'
}

export const sortDrives = (ds: Drive[]): Drive[] =>
  [...ds].sort((a, b) => a.name.localeCompare(b.name) || a.vendor.localeCompare(b.vendor))

export const vendorName = (v: string): string =>
  ({ opencloud: 'OpenCloud', nextcloud: 'Nextcloud' } as Record<string, string>)[v] ?? v
