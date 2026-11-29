/**
 * The storage connection a person chose to remember on this browser, keys included. It is saved per server and
 * personal drive (a user name is not always known). Browser storage may be full, blocked or hold anything: nothing
 * here throws, and what is not a whole connection counts as nothing saved.
 */
export type TargetForm = { endpoint: string; region: string; bucket: string; prefix: string; pathStyle: boolean; accessKeyId: string; secretAccessKey: string }
export type DriveRef = { acct: string; drive: string }

const TEXT = ['endpoint', 'region', 'bucket', 'prefix', 'accessKeyId', 'secretAccessKey'] as const
const keyOf = (d: DriveRef) => `odraz.archive.target:${d.acct}|${d.drive}`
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

export function forgetTargets(drives: DriveRef[]): void {
  for (const d of drives) quietly(() => localStorage.removeItem(keyOf(d)))
}

function read(d: DriveRef): TargetForm | null {
  try {
    const v = JSON.parse(localStorage.getItem(keyOf(d)) ?? 'null') as Record<string, unknown> | null
    if (!v || TEXT.some((k) => typeof v[k] !== 'string') || !v.bucket || !v.accessKeyId || !v.secretAccessKey) return null
    const f = Object.fromEntries(TEXT.map((k) => [k, v[k]])) as Omit<TargetForm, 'pathStyle'>
    return { ...f, pathStyle: v.pathStyle === true }
  } catch {
    return null
  }
}

/** The one connection saved for these drives; 'differ' if they have different ones: then none is guessed. */
export function savedTarget(drives: DriveRef[]): TargetForm | 'differ' | null {
  const found = drives.map(read).filter((f) => f !== null)
  if (!found.length) return null
  const spelled = (f: TargetForm) => JSON.stringify([...TEXT.map((k) => f[k]), f.pathStyle])
  return found.every((f) => spelled(f) === spelled(found[0]!)) ? found[0]! : 'differ'
}
