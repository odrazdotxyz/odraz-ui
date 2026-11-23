import { describe, expect, it } from 'vitest'
import { byName, isHidden, loadCategory, type Lister } from '@/apps/drive/browse'
import { keyOf, rangeKeys } from '@/apps/drive/selection'
import type { Drive } from '@/lib/groups'

const drive = (o: Partial<Drive>): Drive => ({ acct: 'oc', vendor: 'opencloud', id: 'p', name: 'Me', kind: 'personal', readOnly: false, ...o }) as Drive
const e = (name: string, isDir = false) => ({ name, path: '/' + name, isDir, size: 1 })

describe('sorting and hiding', () => {
  it('puts folders first, then names naturally', () => {
    const s = [e('b.txt'), e('a10'), e('a2'), e('Zed', true)].sort(byName).map((x) => x.name)
    expect(s).toEqual(['Zed', 'a2', 'a10', 'b.txt'])
  })
  it('hides dot-folders', () => {
    expect(isHidden({ name: '.odraz' })).toBe(true)
    expect(isHidden({ name: 'odraz' })).toBe(false)
  })
})

describe('loadCategory', () => {
  it('merges the personal drives of several servers, tagging each row', async () => {
    const list: Lister = async (acct) => ({ path: '/', entries: [e(acct + '-file')] })
    const r = await loadCategory('personal', [drive({}), drive({ acct: 'nc', vendor: 'nextcloud', id: 'personal' })], list)
    expect(r.entries.map((x) => [x.name, x.acct, x.drive, x.vendor])).toEqual([
      ['nc-file', 'nc', 'personal', 'nextcloud'],
      ['oc-file', 'oc', 'p', 'opencloud'],
    ])
  })
  it('does not list a Nextcloud team folder twice', async () => {
    const drives = [drive({ acct: 'nc', vendor: 'nextcloud', id: 'personal' }), drive({ acct: 'nc', vendor: 'nextcloud', id: 'team:Design', name: 'Design', kind: 'project' })]
    const list: Lister = async () => ({ path: '/', entries: [e('Design', true), e('Notes', true)] })
    const r = await loadCategory('personal', drives, list)
    expect(r.entries.map((x) => x.name)).toEqual(['Notes'])
  })
  it('lists team spaces without calling the server', async () => {
    const list: Lister = async () => {
      throw new Error('must not be called')
    }
    const r = await loadCategory('teams', [drive({ id: 't', name: 'Docs', kind: 'project', used: 5 })], list)
    expect(r.entries).toMatchObject([{ name: 'Docs', isSpace: true, isDir: true, used: 5 }])
  })
  it('reports a failing server and keeps the others', async () => {
    const list: Lister = async (acct) => {
      if (acct === 'nc') throw Object.assign(new Error('boom'), { status: 500 })
      return { path: '/', entries: [e('x')] }
    }
    const r = await loadCategory('personal', [drive({}), drive({ acct: 'nc', vendor: 'nextcloud', id: 'personal' })], list)
    expect(r.entries).toHaveLength(1)
    expect(r.errors).toEqual(['Nextcloud: boom'])
  })
  it('stays quiet about 401 (the session ended; the shell handles it)', async () => {
    const list: Lister = async () => {
      throw Object.assign(new Error('not signed in'), { status: 401 })
    }
    expect((await loadCategory('personal', [drive({})], list)).errors).toEqual([])
  })
})

describe('selection ranges', () => {
  const rows = ['a', 'b', 'c', 'd'].map((n) => ({ acct: 'x', drive: 'y', path: '/' + n }))
  it('selects a shift-click range in either direction', () => {
    expect(rangeKeys(rows, keyOf(rows[1]!), keyOf(rows[3]!))).toEqual([keyOf(rows[1]!), keyOf(rows[2]!), keyOf(rows[3]!)])
    expect(rangeKeys(rows, keyOf(rows[3]!), keyOf(rows[1]!))).toHaveLength(3)
  })
  it('falls back to the one clicked row without an anchor', () => {
    expect(rangeKeys(rows, null, keyOf(rows[2]!))).toEqual([keyOf(rows[2]!)])
    expect(rangeKeys(rows, 'gone', keyOf(rows[2]!))).toEqual([keyOf(rows[2]!)])
  })
})
