/**
 * Which files the document editor opens. Must match the gateway (internal/editor): editable ones are saved back in
 * their own format; the others (old binary formats, PDF) open read-only because saving would convert them.
 */
export const EDITABLE = ['docx', 'odt', 'txt', 'xlsx', 'ods', 'csv', 'pptx', 'odp'] as const
export const VIEWABLE = ['doc', 'rtf', 'xls', 'ppt', 'pdf'] as const

export type EditKind = 'edit' | 'view'

export function editKind(name: string, isDir?: boolean): EditKind | null {
  if (isDir) return null
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return null // no extension (a leading dot is a hidden file, not an extension)
  const ext = name.slice(dot + 1).toLowerCase()
  if ((EDITABLE as readonly string[]).includes(ext)) return 'edit'
  if ((VIEWABLE as readonly string[]).includes(ext)) return 'view'
  return null
}
