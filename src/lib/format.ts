/** Human-readable size: 1536 -> "1.5 KB". */
export function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let i = -1
  do {
    n /= 1024
    i++
  } while (n >= 1024 && i < units.length - 1)
  return `${n >= 100 ? n.toFixed(0) : n.toFixed(1)} ${units[i]}`
}

/** A percentage for the usage bar: tiny values read "<0.1%", small ones keep a decimal. */
export function fmtPct(p: number): string {
  if (p < 0.1) return '<0.1%'
  if (p < 10) return `${p.toFixed(1)}%`
  return `${Math.round(p)}%`
}

export function fmtDate(iso: string | undefined, locale?: string): string {
  if (!iso) return ''
  return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
}

/** join('/a', 'b') -> '/a/b'; join('/', 'b') -> '/b' */
export const joinPath = (dir: string, name: string): string => `${dir === '/' ? '' : dir}/${name}`
export const parentOf = (p: string): string => p.slice(0, p.lastIndexOf('/')) || '/'
export const baseOf = (p: string): string => p.slice(p.lastIndexOf('/') + 1)

/** The breadcrumb trail of a path: '/a/b' -> [{name:'a', path:'/a'}, {name:'b', path:'/a/b'}] */
export function crumbsOf(p: string): { name: string; path: string }[] {
  const out: { name: string; path: string }[] = []
  let acc = ''
  for (const part of p.split('/').filter(Boolean)) {
    acc += `/${part}`
    out.push({ name: part, path: acc })
  }
  return out
}
