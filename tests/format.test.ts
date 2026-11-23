import { describe, expect, it } from 'vitest'
import { baseOf, crumbsOf, fmtPct, fmtSize, joinPath, parentOf } from '@/lib/format'
import { categoryOfKind, categorySummary, drivesOf, sortDrives, vendorName, type Drive } from '@/lib/groups'
import { fileUrl, zipUrl } from '@/api/urls'

const d = (o: Partial<Drive>): Drive => ({ acct: 'a', vendor: 'opencloud', id: 'i', name: 'n', kind: 'personal', readOnly: false, ...o }) as Drive

describe('format', () => {
  it('sizes', () => {
    expect(fmtSize(0)).toBe('0 B')
    expect(fmtSize(1023)).toBe('1023 B')
    expect(fmtSize(1536)).toBe('1.5 KB')
    expect(fmtSize(5 * 1024 ** 3)).toBe('5.0 GB')
    expect(fmtSize(250 * 1024 ** 2)).toBe('250 MB')
  })
  it('percentages', () => {
    expect(fmtPct(0.04)).toBe('<0.1%')
    expect(fmtPct(0.2)).toBe('0.2%')
    expect(fmtPct(42.4)).toBe('42%')
  })
  it('paths', () => {
    expect(joinPath('/', 'a')).toBe('/a')
    expect(joinPath('/x', 'a')).toBe('/x/a')
    expect(parentOf('/a/b')).toBe('/a')
    expect(parentOf('/a')).toBe('/')
    expect(baseOf('/a/b.txt')).toBe('b.txt')
    expect(crumbsOf('/')).toEqual([])
    expect(crumbsOf('/a/b')).toEqual([{ name: 'a', path: '/a' }, { name: 'b', path: '/a/b' }])
  })
})

describe('groups', () => {
  it('maps drive kinds to the three groups', () => {
    expect(categoryOfKind('personal')).toBe('personal')
    expect(categoryOfKind('project')).toBe('teams')
    expect(categoryOfKind('shared')).toBe('shared')
    expect(categoryOfKind('other')).toBe('shared')
  })
  it('filters and summarises', () => {
    const ds = [d({ id: '1' }), d({ id: '2', kind: 'project' }), d({ id: '3', kind: 'project' })]
    expect(drivesOf(ds, 'teams')).toHaveLength(2)
    expect(categorySummary(ds, 'teams')).toBe('2 spaces')
    expect(categorySummary(ds, 'personal')).toBe('Your files')
    expect(categorySummary(ds, 'shared')).toBe('Nothing connected')
  })
  it('sorts by name then vendor', () => {
    const s = sortDrives([d({ name: 'b' }), d({ name: 'a', vendor: 'opencloud' }), d({ name: 'a', vendor: 'nextcloud' })])
    expect(s.map((x) => x.name + x.vendor)).toEqual(['anextcloud', 'aopencloud', 'bopencloud'])
  })
  it('names vendors', () => {
    expect(vendorName('nextcloud')).toBe('Nextcloud')
    expect(vendorName('other')).toBe('other')
  })
})

describe('urls', () => {
  it('encodes drive ids and paths (OpenCloud ids contain $)', () => {
    const u = fileUrl({ acct: 'oc', drive: 'a$b', path: '/x y/é.txt' }, { inline: true })
    expect(u).toBe('/api/v1/file?acct=oc&drive=a%24b&path=%2Fx+y%2F%C3%A9.txt&inline=1')
  })
  it('zip repeats item', () => {
    expect(zipUrl([{ acct: 'a', drive: 'd', path: '/1' }, { acct: 'b', drive: 'e', path: '/2' }])).toBe('/api/v1/zip?item=a%7Cd%7C%2F1&item=b%7Ce%7C%2F2')
  })
})
