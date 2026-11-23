import { describe, expect, it } from 'vitest'
import { editKind } from '@/apps/drive/editable'

describe('editKind', () => {
  it('edits Office, OpenDocument and plain text', () => {
    for (const n of ['a.docx', 'B.XLSX', 'c.pptx', 'd.odt', 'e.ods', 'f.odp', 'g.txt', 'h.csv']) expect(editKind(n)).toBe('edit')
  })
  it('only views PDF and old binary formats (saving would convert them)', () => {
    for (const n of ['a.pdf', 'b.doc', 'c.xls', 'd.ppt', 'e.rtf']) expect(editKind(n)).toBe('view')
  })
  it('ignores everything else, folders and names without an extension', () => {
    expect(editKind('a.png')).toBeNull()
    expect(editKind('docx')).toBeNull()
    expect(editKind('x.docx', true)).toBeNull()
  })
})
