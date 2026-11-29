/** URLs the browser itself fetches (links, <img>, <video>): file bytes are not JSON, so they are built, not fetched. */
type At = { acct: string; drive: string; path: string }

const qs = (o: Record<string, string | number | undefined>): string => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined) p.set(k, String(v))
  return p.toString()
}

export const fileUrl = (e: At, extra: { inline?: boolean } = {}): string =>
  `/api/v1/file?${qs({ acct: e.acct, drive: e.drive, path: e.path, inline: extra.inline ? 1 : undefined })}`
export const thumbUrl = (e: At, size = 256): string => `/api/v1/thumb?${qs({ acct: e.acct, drive: e.drive, path: e.path, size })}`
export const avatarUrl = (acct: string, size = 64): string => `/api/v1/avatar?${qs({ acct, size })}`
export const zipUrl = (items: At[]): string => {
  const p = new URLSearchParams()
  for (const i of items) p.append('item', `${i.acct}|${i.drive}|${i.path}`)
  return `/api/v1/zip?${p}`
}
export const archiveThumbUrl = (i: { acct: string; drive: string; id: string }): string => `/api/v1/archive/thumb?${qs({ acct: i.acct, drive: i.drive, id: i.id })}`
export const loginUrl = (backend: string): string => `/auth/login?${qs({ backend })}`
