/**
 * The storage connection a person chose to remember on this browser, keys included. It is saved per server, personal
 * drive and user name: a drive's id alone does not say whose it is (Nextcloud calls every user's drive "personal"),
 * and one person's keys must never reach another's session. Browser storage may be full, blocked or hold anything:
 * nothing here throws, and what is not a whole connection counts as nothing saved.
 */
export type TargetForm = { endpoint: string; region: string; bucket: string; prefix: string; pathStyle: boolean; accessKeyId: string; secretAccessKey: string }
export type DriveRef = { acct: string; drive: string; user?: string }
type Where = { endpoint: string; bucket: string; prefix: string }

/** The drives a storage can be remembered for: your own writable ones, where it can be told that they are yours. */
export function refsFor(drives: { acct: string; id: string; kind: string; readOnly: boolean }[], backends: { id: string; vendor: string; user?: string }[]): DriveRef[] {
  return drives.flatMap((d) => {
    const b = backends.find((x) => x.id === d.acct)
    if (d.kind !== 'personal' || d.readOnly || !b || (!b.user && b.vendor === 'nextcloud')) return []
    return [{ acct: d.acct, drive: d.id, user: b.user }]
  })
}

const TEXT = ['endpoint', 'region', 'bucket', 'prefix', 'accessKeyId', 'secretAccessKey'] as const
const PREFIX = 'odraz.archive.target:'
const keyOf = (d: DriveRef) => `${PREFIX}${d.acct}|${d.drive}|${d.user ?? ''}`
const quietly = (fn: () => void) => {
  try {
    fn()
  } catch {
    /* not remembered, or not forgettable: blocked or full storage */
  }
}

export function saveTarget(drives: DriveRef[], form: TargetForm): void {
  for (const d of drives) quietly(() => localStorage.setItem(keyOf(d), JSON.stringify(form)))
}

function read(key: string): TargetForm | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Record<string, unknown> | null
    if (!v || TEXT.some((k) => typeof v[k] !== 'string') || !v.bucket || !v.accessKeyId || !v.secretAccessKey) return null
    const f = Object.fromEntries(TEXT.map((k) => [k, v[k]])) as Omit<TargetForm, 'pathStyle'>
    return { ...f, pathStyle: v.pathStyle === true }
  } catch {
    return null
  }
}

const spelled = (f: TargetForm) => JSON.stringify([...TEXT.map((k) => f[k]), f.pathStyle])
/** The same place, however it was typed (a scheme or a slash at an end more or less). */
const place = (w: Where) => JSON.stringify([w.endpoint.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, ''), w.bucket.trim(), w.prefix.trim().replace(/^\/+|\/+$/g, '')])

/**
 * Forgets what these drives have saved, and every copy of it or of `storages` saved for another drive: a server that
 * is not connected now must not bring back what was removed.
 */
export function forgetTargets(drives: DriveRef[], storages: Where[] = []): void {
  const own = new Set(drives.map(keyOf))
  const forms = new Set(drives.map((d) => read(keyOf(d))).flatMap((f) => (f ? [spelled(f)] : [])))
  const places = new Set(storages.map(place))
  let keys: string[] = []
  quietly(() => (keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.startsWith(PREFIX))))
  for (const key of new Set([...own, ...keys])) {
    const f = read(key)
    if (own.has(key) || (f && (forms.has(spelled(f)) || places.has(place(f))))) quietly(() => localStorage.removeItem(key))
  }
}

/** The one connection saved for these drives; 'differ' if they have different ones: then none is guessed. */
export function savedTarget(drives: DriveRef[]): TargetForm | 'differ' | null {
  const found = drives.map((d) => read(keyOf(d))).filter((f) => f !== null)
  if (!found.length) return null
  return found.every((f) => spelled(f) === spelled(found[0]!)) ? found[0]! : 'differ'
}
