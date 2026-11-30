import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { forgetTargets, refsFor, saveTarget, savedTarget, type TargetForm } from '@/lib/remember'
import { useArchive } from '@/stores/archive'
import { useToasts } from '@/stores/toasts'

const form: TargetForm = { endpoint: 'https://s3.test', region: '', bucket: 'b', prefix: '', pathStyle: false, accessKeyId: 'KEYID', secretAccessKey: 'SECRET' }
const drives = [{ acct: 'oc', drive: 'p', user: 'alice' }, { acct: 'nc', drive: 'personal', user: 'alice' }]
const key = 'odraz.archive.target:oc|p|alice'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const none = { configured: false, persistent: false }
const on = { configured: true, persistent: false, endpoint: 'https://s3.test', bucket: 'b' }
const list = { items: [], problems: [], errors: {}, targets: [{ acct: 'oc', drive: 'p', endpoint: 'https://old', bucket: 'ob', prefix: 'pre' }], truncated: false }

/** A gateway whose answers the test sets; it records what was sent. */
function gateway(o: { target?: unknown; put?: Response } = {}) {
  const sent: { method: string; path: string; body: unknown }[] = []
  let target: unknown = o.target ?? none
  vi.stubGlobal('fetch', async (req: Request) => {
    const path = new URL(req.url).pathname
    const body = req.method === 'PUT' ? await req.clone().json() : undefined
    sent.push({ method: req.method, path, body })
    if (path === '/api/v1/archive/items') return json(list)
    if (path === '/api/v1/archive/target' && req.method === 'PUT') {
      if (o.put) return o.put.clone()
      target = on
    }
    if (path === '/api/v1/archive/target' && req.method === 'DELETE') target = none
    return json(target)
  })
  return sent
}
const puts = (sent: { method: string; body: unknown }[]) => sent.filter((r) => r.method === 'PUT')

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('remembering a storage', () => {
  it('saves a target only after the gateway accepted it, and only if asked', async () => {
    gateway({ put: json({ error: 'refused', code: 'target_auth' }, 422) })
    await expect(useArchive().connect(form, true, drives)).rejects.toThrow('refused')
    expect(localStorage.length).toBe(0)
    const sent = gateway()
    await useArchive().connect(form, true, drives)
    expect(savedTarget(drives)).toEqual(form)
    expect(localStorage.length).toBe(2)
    expect(puts(sent)[0]).toMatchObject({ body: { endpoint: 'https://s3.test', bucket: 'b', accessKeyId: 'KEYID', secretAccessKey: 'SECRET' } })
    expect(puts(sent)[0]!.body).not.toHaveProperty('pathStyle')
    await useArchive().connect({ ...form, pathStyle: true }, false, drives)
    expect(localStorage.length).toBe(0)
    expect(puts(sent)[1]).toMatchObject({ body: { pathStyle: true } })
  })

  it('survives storage that throws or holds junk', async () => {
    for (const junk of ['{', 'null', '[]', '"x"', '{"bucket":"b"}', JSON.stringify({ ...form, secretAccessKey: 7 })]) {
      localStorage.setItem(key, junk)
      expect(savedTarget(drives), junk).toBeNull()
    }
    gateway()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    await useArchive().connect(form, true, drives)
    await useArchive().connect(form, false, drives)
    expect(useArchive().target?.configured).toBe(true)
    expect(savedTarget(drives)).toBeNull()
    expect(() => forgetTargets(drives)).not.toThrow()
  })

  it('reconnects with the one saved target when the gateway has none', async () => {
    saveTarget([drives[1]!], form)
    const sent = gateway()
    await Promise.all([useArchive().autoConnect(drives), useArchive().autoConnect(drives)])
    expect(puts(sent)).toHaveLength(1)
    expect(puts(sent)[0]).toMatchObject({ body: { bucket: 'b', secretAccessKey: 'SECRET' } })
  })

  it('does not reconnect when connected, when saved targets differ, or when nothing is saved', async () => {
    let sent = gateway()
    await useArchive().autoConnect(drives)
    expect(sent).toHaveLength(0)
    saveTarget([drives[0]!], form)
    sent = gateway({ target: on })
    await useArchive().autoConnect(drives)
    expect(puts(sent)).toHaveLength(0)
    saveTarget([drives[1]!], { ...form, bucket: 'other' })
    expect(savedTarget(drives)).toBe('differ')
    sent = gateway()
    await useArchive().autoConnect(drives)
    expect(puts(sent)).toHaveLength(0)
  })

  it('keeps the saved target and says so when reconnecting fails', async () => {
    saveTarget(drives, form)
    gateway({ put: json({ error: 'the target refused KEYID with SECRET', code: 'target_auth' }, 422) })
    const e = await useArchive().autoConnect(drives).catch((x: Error) => x)
    expect((e as Error).message).toContain('refused')
    expect((e as Error).message).not.toMatch(/SECRET|KEYID/)
    expect(savedTarget(drives)).toEqual(form)
  })

  it('reports a failed reconnection once, however often it is asked for', async () => {
    saveTarget(drives, form)
    const sent = gateway({ put: json({ error: 'refused', code: 'target_auth' }, 422) })
    const got = await Promise.allSettled([useArchive().autoConnect(drives), useArchive().autoConnect(drives)])
    expect(got.map((r) => r.status)).toEqual(['rejected', 'fulfilled'])
    expect(puts(sent)).toHaveLength(1)
  })

  it('does not reconnect a storage that is removed while it is looking', async () => {
    saveTarget(drives, form)
    const sent: string[] = []
    let release!: () => void
    let first = true
    vi.stubGlobal('fetch', async (req: Request) => {
      sent.push(req.method)
      if (new URL(req.url).pathname === '/api/v1/archive/items') return json(list)
      if (req.method === 'GET' && first) {
        first = false
        await new Promise<void>((r) => (release = r))
      }
      return json(none)
    })
    const a = useArchive()
    const reconnect = a.autoConnect(drives)
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    await a.remove(drives)
    release()
    await reconnect
    expect(sent).not.toContain('PUT')
    expect(localStorage.length).toBe(0)
  })

  it('forgets the saved target on remove', async () => {
    saveTarget(drives, form)
    gateway({ target: on })
    await useArchive().remove(drives)
    expect(localStorage.length).toBe(0)
    expect(useArchive().target?.configured).toBe(false)
  })
})

describe('answers that cross', () => {
  it('does not let an older look at the storage undo a newer connection', async () => {
    let release!: () => void
    vi.stubGlobal('fetch', async (req: Request) => {
      if (new URL(req.url).pathname === '/api/v1/archive/items') return json(list)
      if (new URL(req.url).pathname === '/api/v1/archive/jobs') return json({ jobs: [] })
      if (req.method === 'PUT') return json(on)
      await new Promise<void>((r) => (release = r))
      return json(none)
    })
    const a = useArchive()
    const look = a.refreshTarget()
    await a.connect(form, false, drives)
    release()
    await look
    expect(a.target?.configured).toBe(true)
  })
})

describe('connecting when needed', () => {
  const mine = { endpoint: 'https://s3.test', bucket: 'b', prefix: '' }
  const other = { endpoint: 'https://old', bucket: 'ob', prefix: 'pre' }

  it('asks to connect when needed', async () => {
    gateway({ target: on })
    const a = useArchive()
    await a.refresh()
    await expect(a.ensureConnected('x')).resolves.toBe(true)
    await expect(a.ensureConnected('x', mine)).resolves.toBe(true)
    expect(a.prompt).toBeNull()
    const asked = a.ensureConnected('Needed to restore.', other)
    await vi.waitFor(() => expect(a.prompt).not.toBeNull())
    expect(a.prompt).toEqual({ reason: 'Needed to restore.', need: other, prefill: other })
    a.answerPrompt(false)
    await expect(asked).resolves.toBe(false)
    expect(a.prompt).toBeNull()
  })

  it('does not ask on a page that was left while it was looking', async () => {
    gateway()
    const a = useArchive()
    location.hash = '#/photos/archive'
    const asked = a.ensureConnected('x')
    location.hash = '#/files'
    await expect(asked).resolves.toBe(false)
    expect(a.prompt).toBeNull()
  })

  it('prefills from what the drives say, never keys, and resolves a pending question on clear', async () => {
    gateway()
    const a = useArchive()
    await a.refresh()
    const asked = a.ensureConnected('x')
    await vi.waitFor(() => expect(a.prompt?.prefill).toEqual(other))
    a.clear()
    await expect(asked).resolves.toBe(false)
    expect(a.items).toEqual([])
    expect(a.target).toBeNull()
  })

  it('is not satisfied by another storage than the one needed', async () => {
    gateway()
    const a = useArchive()
    const asked = a.ensureConnected('x', other)
    await vi.waitFor(() => expect(a.prompt).not.toBeNull())
    await a.connect(form, false, drives)
    a.answerPrompt(true)
    await expect(asked).resolves.toBe(false)
    expect(useToasts().items[0]?.message).toContain('ob/pre')
  })
})

describe('whose keys they are', () => {
  const nc = (user?: string) => refsFor([{ acct: 'nc', id: 'personal', kind: 'personal', readOnly: false }], [{ id: 'nc', vendor: 'nextcloud', user }])

  it('never sends one Nextcloud user the keys another one saved', async () => {
    saveTarget(nc('alice'), form)
    const sent = gateway()
    await useArchive().autoConnect(nc('bob'))
    expect(puts(sent)).toHaveLength(0)
    await useArchive().autoConnect(nc('alice'))
    expect(puts(sent)).toHaveLength(1)
  })

  it('cannot remember where it cannot tell users apart', () => {
    expect(nc(undefined)).toEqual([])
    const drive = (o: object) => ({ acct: 'oc', id: 'u-1', kind: 'personal', readOnly: false, ...o })
    const backends = [{ id: 'oc', vendor: 'opencloud' }]
    // OpenCloud gives every user's drive its own id
    expect(refsFor([drive({}), drive({ id: 't', kind: 'project' }), drive({ id: 'r', readOnly: true })], backends)).toEqual([{ acct: 'oc', drive: 'u-1', user: undefined }])
  })

  const bobs = [{ acct: 'nc', drive: 'personal', user: 'bob' }]
  const unrelated: TargetForm = { ...form, endpoint: 'https://bob.test', bucket: 'bobs', secretAccessKey: 'BOBSECRET' }

  it('forgets on remove every saved copy of that storage, also for servers not connected now', async () => {
    saveTarget(drives, { ...form, endpoint: 's3.test/' })
    saveTarget(bobs, unrelated)
    gateway({ target: on })
    const a = useArchive()
    await a.refreshTarget()
    await a.remove([drives[0]!])
    expect(savedTarget([drives[1]!])).toBeNull()
    expect(savedTarget(bobs)).toEqual(unrelated)
  })

  it('forgets copies saved elsewhere when connecting without remembering', async () => {
    saveTarget(drives, form)
    saveTarget(bobs, unrelated)
    gateway()
    await useArchive().connect({ ...form, bucket: 'another' }, false, [drives[0]!])
    expect(savedTarget(drives)).toBeNull()
    expect(savedTarget(bobs)).toEqual(unrelated)
  })

  it('finds a copy by the storage even where this server saved none', () => {
    saveTarget([drives[1]!], form)
    forgetTargets([drives[0]!], [{ endpoint: 'https://s3.test', bucket: 'b', prefix: '' }])
    expect(localStorage.length).toBe(0)
  })
})

describe('work started elsewhere', () => {
  const busy = (state: string) => {
    const sent: string[] = []
    vi.stubGlobal('fetch', async (req: Request) => {
      const path = new URL(req.url).pathname
      sent.push(`${req.method} ${path}`)
      if (path === '/api/v1/archive/jobs') return json({ jobs: [{ id: 'j', kind: 'archive', state, created: '', items: [] }] })
      return json(path === '/api/v1/archive/items' ? list : on)
    })
    return sent
  }

  it('refuses to change or remove the storage while the gateway has unfinished jobs', async () => {
    saveTarget(drives, form)
    for (const state of ['queued', 'running']) {
      const sent = busy(state)
      await expect(useArchive().remove(drives)).rejects.toThrow('Wait for the current work to finish, or cancel it.')
      await expect(useArchive().connect({ ...form, bucket: 'x' }, false, drives)).rejects.toThrow('Wait for the current work')
      expect(sent.filter((r) => !r.startsWith('GET'))).toEqual([])
      expect(savedTarget(drives)).toEqual(form)
    }
    const sent = busy('done')
    await useArchive().remove(drives)
    expect(sent).toContain('DELETE /api/v1/archive/target')
  })
})
