import type { IconName } from '@/design/icons'

/** Which icon a listing row gets: by being a folder, a team space, or by the file's type. */
export function iconFor(e: { name: string; isDir?: boolean; isSpace?: boolean; mime?: string }): IconName {
  if (e.isSpace) return 'users'
  if (e.isDir) return 'folder'
  const m = (e.mime ?? '').split(';')[0] ?? ''
  if (m.startsWith('image/')) return 'image'
  if (m.startsWith('video/') || /\.(mp4|m4v|webm|ogv|mov)$/i.test(e.name)) return 'film'
  if (m === 'text/csv' || /\.(csv|xlsx|ods|xls)$/i.test(e.name)) return 'table'
  if (m === 'application/json') return 'braces'
  if (m.startsWith('text/') || /\.(docx|odt|doc|rtf|txt|md|pdf)$/i.test(e.name)) return 'fileText'
  if (/\.(bin|zip|gz|tar|7z)$/i.test(e.name)) return 'archive'
  return 'file'
}
