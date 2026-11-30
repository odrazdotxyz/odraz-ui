import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { framesHeld, useArchiveQueue, type Unit } from '@/stores/archiveQueue'
import { videoFrame } from '@/lib/videoFrame'

vi.mock('@/lib/videoFrame', () => ({ videoFrame: vi.fn() }))
const frames = vi.mocked(videoFrame)

type Item = { acct: string; drive: string; path?: string; id?: string; thumbnail?: string; keepsFile?: boolean; state: string; stage?: string; done: number; total: number; error?: string; code?: string; result?: unknown }
type Job = { id: string; kind: string; state: string; created: string; items: Item[] }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** A gateway that keeps jobs. By default a job is finished when it is first asked about. */
function gateway() {
  const g = {
    sent: [] as { method: string; path: string; body?: { kind: string; items: Omit<Item, 'state' | 'done' | 'total'>[] } }[],
    jobs: [] as Job[],
    advance: (j: Job) => {
      j.state = 'done'
      for (const it of j.items) if (it.state === 'queued') Object.assign(it, { state: 'done', result: it.path ? { id: 'x' } : { path: `/restored/${it.id}` } })
    },
    post: null as null | (() => Response | undefined | Promise<Response | undefined>),
    list: null as null | (() => Promise<Response>),
    items: [] as { acct: string; drive: string; id: string; originalPath: string }[],
    poll: null as null | (() => Response | undefined),
  }
  vi.stubGlobal('fetch', async (req: Request) => {
    const path = new URL(req.url).pathname
    const body = req.method === 'POST' ? await req.clone().json() : undefined
    g.sent.push({ method: req.method, path, body })
    if (path === '/api/v1/archive/jobs' && req.method === 'POST') {
      const own = await g.post?.()
      if (own) return own
      const j: Job = { id: `j${g.jobs.length + 1}`, kind: body.kind, state: 'queued', created: '2026-01-01T00:00:00Z', items: body.items.map((i: object) => ({ ...i, state: 'queued', done: 0, total: 1 })) }
      g.jobs.push(j)
      return json(j, 202)
    }
    if (path === '/api/v1/archive/jobs') return g.list ? g.list() : json({ jobs: g.jobs })
    if (path === '/api/v1/archive/items') return json({ items: g.items, problems: [], errors: {}, targets: [], truncated: false })
    const j = g.jobs.find((x) => path.endsWith(`/${x.id}`))
    if (req.method === 'DELETE') {
      if (!j) return json({ error: 'no such job', code: 'not_found' }, 404)
      j.state = 'cancelled'
      for (const it of j.items) if (it.state !== 'done' && it.state !== 'failed') it.state = 'cancelled'
      return json(j)
    }
    const own = g.poll?.()
    if (own) return own
    if (!j) return json({ error: 'no such job', code: 'not_found' }, 404)
    if (j.state !== 'cancelled') g.advance(j)
    return json(j)
  })
  return g
}

const files = (n: number, o: Partial<Unit> = {}): Unit[] => Array.from({ length: n }, (_, i) => ({ acct: 'oc', drive: 'p', name: `f${i}.jpg`, path: `/f${i}.jpg`, ...o }))
const posts = (g: ReturnType<typeof gateway>) => g.sent.filter((r) => r.method === 'POST').map((r) => r.body!)
const run = (ms = 1000) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  frames.mockReset()
  frames.mockResolvedValue(null)
})
afterEach(() => {
  useArchiveQueue().clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the queue', () => {
  it('sends 1200 files as three jobs, one at a time, and counts them as one run', async () => {
    const g = gateway()
    const advance = g.advance
    let hold = true
    g.advance = (j) => (hold ? undefined : advance(j))
    const q = useArchiveQueue()
    const key = q.start('archive', files(1200))
    await run(5000)
    expect(posts(g)).toHaveLength(1)
    expect(q.unsent).toBe(true)
    expect(q.busy).toBe(true)
    hold = false
    const end = q.finished(key)
    await run(3500)
    expect(posts(g).map((b) => b.items.length)).toEqual([500, 500, 200])
    expect(await end).toMatchObject({ key, total: 1200, done: 1200, state: 'done', failed: [] })
    expect(q.busy).toBe(false)
    expect(q.unsent).toBe(false)
    await run(4000)
    expect(q.runs).toHaveLength(0)
  })

  it('keeps a batch under 20 videos and 8 MiB of thumbnails, sending frames only for videos', async () => {
    const g = gateway()
    frames.mockResolvedValue('AAAA')
    useArchiveQueue().start('archive', [...files(25, { video: true }), ...files(2).map((u) => ({ ...u, path: '/p' + u.path }))])
    await run(5000)
    expect(posts(g).map((b) => b.items.length)).toEqual([20, 7])
    expect(frames).toHaveBeenCalledTimes(25)
    expect(frames.mock.calls[0]![0]).toContain('/api/v1/file?acct=oc&drive=p&path=%2Ff0.jpg&inline=1')
    expect(posts(g)[0]!.items[0]!.thumbnail).toBe('AAAA')
    expect(posts(g)[1]!.items[6]).not.toHaveProperty('thumbnail')

    const three = 'A'.repeat(4 * 1024 * 1024) // 3 MiB decoded: over what one thumbnail may be
    const one = 'A'.repeat(2 * 1024 * 1024) // 1.5 MiB decoded
    frames.mockReset()
    frames.mockResolvedValueOnce(three).mockResolvedValue(one)
    useArchiveQueue().start('archive', files(10, { video: true }))
    await run(10000)
    const next = posts(g).slice(2)
    expect(next.map((b) => b.items.length)).toEqual([6, 4])
    expect(next[0]!.items[0]).not.toHaveProperty('thumbnail')
    expect(frames).toHaveBeenCalledTimes(10) // a frame kept for the next batch is not taken again
  })

  it('sends keepsFile and ids for delete, ids for restore, one item per drive for rescan', async () => {
    const g = gateway()
    const q = useArchiveQueue()
    const unit = { acct: 'oc', drive: 'p', name: 'a.jpg', id: 'A', originalPath: '/a.jpg' }
    q.start('delete', [{ ...unit, keepsFile: true }, { ...unit, id: 'B', keepsFile: false }])
    q.start('restore', [unit])
    q.start('rescan', [{ acct: 'oc', drive: 'p', name: 'OpenCloud' }])
    await run(8000)
    expect(posts(g)).toEqual([
      { kind: 'delete', items: [{ acct: 'oc', drive: 'p', id: 'A', keepsFile: true }, { acct: 'oc', drive: 'p', id: 'B', keepsFile: false }] },
      { kind: 'restore', items: [{ acct: 'oc', drive: 'p', id: 'A' }] },
      { kind: 'rescan', items: [{ acct: 'oc', drive: 'p' }] },
    ])
  })

  it('waits and resends when the gateway is busy', async () => {
    const g = gateway()
    let busy = 2
    g.post = () => (busy-- > 0 ? json({ error: 'busy', code: 'busy' }, 429) : undefined)
    const q = useArchiveQueue()
    q.start('archive', files(1))
    await run(2500)
    expect(posts(g)).toHaveLength(1)
    await run(10000)
    expect(posts(g)).toHaveLength(3)
    expect(posts(g)[2]).toEqual(posts(g)[0])
    expect(q.runs.every((r) => r.failed.length === 0)).toBe(true)
  })

  it('records a failed item and a refused batch, and carries on with the rest', async () => {
    const g = gateway()
    let n = 0
    g.post = () => (n++ === 0 ? json({ error: 'no drive "p"', code: 'not_found' }, 404) : undefined)
    const advance = g.advance
    g.advance = (j) => {
      Object.assign(j.items[0]!, { state: 'failed', error: 'the storage refused the upload', code: 'target_error' })
      advance(j)
    }
    const q = useArchiveQueue()
    const key = q.start('archive', files(502))
    await run(5000)
    const r = q.runs[0]!
    expect([r.state, r.done, r.failed.length]).toEqual(['done', 1, 501])
    expect(r.failed[0]).toEqual({ name: 'f0.jpg', message: 'no drive "p"' })
    expect(r.failed[500]).toEqual({ name: 'f500.jpg', message: 'the storage refused the upload' })
    await run(60000)
    expect(q.runs.map((x) => x.key)).toEqual([key]) // it stays until closed
    q.dismiss(key)
    expect(q.runs).toHaveLength(0)
  })

  it('shows the current file and stage, and bumps revision per finished item', async () => {
    const g = gateway()
    let step = 0
    g.advance = (j) => {
      step++
      if (step === 1) Object.assign(j.items[0]!, { state: 'running', stage: 'verifying' })
      else if (step === 2) {
        j.items[0]!.state = 'done'
        Object.assign(j.items[1]!, { state: 'running', stage: 'uploading' })
      } else {
        j.items[1]!.state = 'done'
        j.state = 'done'
      }
      j.state = step < 3 ? 'running' : 'done'
    }
    const q = useArchiveQueue()
    q.start('archive', files(2))
    await run(1000)
    expect(q.runs[0]).toMatchObject({ current: { name: 'f0.jpg', stage: 'verifying' }, done: 0, state: 'running' })
    expect(q.revision).toBe(0)
    await run(1000)
    expect(q.runs[0]).toMatchObject({ current: { name: 'f1.jpg', stage: 'uploading' }, done: 1 })
    expect(q.revision).toBe(1)
    await run(1000)
    expect(q.runs[0]).toMatchObject({ current: null, done: 2, state: 'done' })
    expect(q.revision).toBe(2)
  })

  it('cancel deletes the running job and sends nothing more; finished items stay counted', async () => {
    const g = gateway()
    g.advance = (j) => {
      j.state = 'running'
      j.items[0]!.state = 'done'
    }
    const q = useArchiveQueue()
    const key = q.start('archive', files(700))
    const waiting = q.start('archive', files(1))
    await run(2000)
    await q.cancel(waiting)
    await q.cancel(key)
    await run(3000)
    expect(g.sent.filter((r) => r.method === 'DELETE').map((r) => r.path)).toEqual(['/api/v1/archive/jobs/j1'])
    expect(posts(g)).toHaveLength(1)
    expect(await q.finished(key)).toMatchObject({ state: 'cancelled', done: 1, failed: [] })
    expect(q.busy).toBe(false)
  })

  it('cancels a job that was accepted after the cancel', async () => {
    const g = gateway()
    let accept!: () => void
    g.post = () => new Promise<undefined>((r) => (accept = () => r(undefined)))
    const q = useArchiveQueue()
    const key = q.start('archive', files(1))
    await run(10)
    await q.cancel(key) // the request is on its way
    accept()
    await run(3000)
    expect(g.sent.filter((r) => r.method !== 'GET').map((r) => r.method)).toEqual(['POST', 'DELETE'])
  })

  it('clear stops everything: no request after it, even from a poll already pending', async () => {
    const g = gateway()
    g.advance = () => {}
    const q = useArchiveQueue()
    const key = q.start('archive', files(700))
    await run(2000)
    const end = q.finished(key)
    q.clear()
    const n = g.sent.length
    await run(60000)
    expect(g.sent).toHaveLength(n)
    expect(q.runs).toHaveLength(0)
    expect((await end).state).toBe('cancelled')

    let release!: (v: string | null) => void
    frames.mockImplementation(() => new Promise((r) => (release = r)))
    q.start('archive', files(1, { video: true }))
    await run(100)
    q.clear()
    release('AAAA')
    await run(60000)
    expect(g.sent).toHaveLength(n)
    frames.mockResolvedValue(null)
    q.start('archive', files(1)) // and a later sign-in works
    await run(3000)
    expect(posts(g)).toHaveLength(2)
  })

  it('drops what waits for a server that is disconnected', async () => {
    const g = gateway()
    g.advance = () => {}
    const q = useArchiveQueue()
    q.start('archive', files(500))
    q.start('archive', [...files(1), ...files(1, { acct: 'nc' })])
    await run(2000)
    q.disconnected('oc')
    expect(q.runs[1]!.failed).toEqual([{ name: 'f0.jpg', message: 'The server was disconnected.' }])
    g.advance = (j) => {
      j.state = 'done'
      for (const it of j.items) it.state = 'done'
    }
    await run(5000)
    expect(posts(g)[1]!.items.map((i) => i.acct)).toEqual(['nc'])
  })

  it('keeps polling after a network error; fails the items of a job that is gone', async () => {
    const g = gateway()
    let broken = 3
    g.poll = () => {
      if (broken-- > 0) throw new TypeError('network')
      return undefined
    }
    const q = useArchiveQueue()
    q.start('archive', files(1))
    await run(8000)
    expect(q.revision).toBe(1)
    g.poll = () => json({ error: 'no such job', code: 'not_found' }, 404)
    q.start('archive', files(2))
    await run(5000)
    expect(q.runs.at(-1)).toMatchObject({ state: 'done', done: 0, failed: [{ name: 'f0.jpg', message: 'The gateway no longer has this job.' }, { name: 'f1.jpg', message: 'The gateway no longer has this job.' }] })
  })

  it('says so when the gateway stopped a job', async () => {
    const g = gateway()
    g.advance = (j) => {
      j.state = 'cancelled'
      j.items[0]!.state = 'cancelled'
    }
    const q = useArchiveQueue()
    q.start('archive', files(1))
    await run(3000)
    expect(q.runs[0]!.failed).toEqual([{ name: 'f0.jpg', message: 'It was stopped.' }])
  })

  it('adopts unfinished jobs after a reload, and ignores finished ones', async () => {
    const g = gateway()
    const item = (o: Partial<Item>): Item => ({ acct: 'oc', drive: 'p', state: 'queued', done: 0, total: 1, ...o })
    g.jobs.push(
      { id: 'old', kind: 'archive', state: 'done', created: '', items: [item({ path: '/a.jpg', state: 'done' })] },
      { id: 'now', kind: 'delete', state: 'running', created: '', items: [item({ id: 'ID1', state: 'done' }), item({ id: 'ID2' })] },
    )
    const q = useArchiveQueue()
    await q.adopt()
    expect(q.runs).toHaveLength(1)
    expect(q.runs[0]).toMatchObject({ verb: 'delete', total: 2, state: 'running' })
    await q.adopt()
    expect(q.runs).toHaveLength(1)
    await run(3000)
    expect(q.runs[0]).toMatchObject({ done: 2, state: 'done' })
    expect(posts(g)).toHaveLength(0)
  })

  it('notes a restore under another name and keeps that run', async () => {
    const g = gateway()
    g.advance = (j) => {
      j.state = 'done'
      Object.assign(j.items[0]!, { state: 'done', result: { path: '/Photos/a (restored).jpg' } })
      Object.assign(j.items[1]!, { state: 'done', result: { path: '/Photos/b.jpg' } })
    }
    const q = useArchiveQueue()
    const unit = (n: string) => ({ acct: 'oc', drive: 'p', name: n, id: n, originalPath: `/Photos/${n}` })
    const key = q.start('restore', [unit('a.jpg'), unit('b.jpg')])
    await run(60000)
    expect(q.runs.map((r) => r.key)).toEqual([key])
    expect(q.runs[0]!.notes).toEqual(['a.jpg was restored as a (restored).jpg'])
  })

  it('does not claim to know what happened when the answer to a batch is lost', async () => {
    const g = gateway()
    const q = useArchiveQueue()
    const lost = 'No answer came from the gateway, so this may or may not have been done.'
    g.post = () => {
      throw new TypeError('network')
    }
    q.start('archive', files(1))
    await run(3000)
    g.post = () => new Response('<html>', { status: 504 }) // a proxy that gave up waiting
    q.start('archive', files(1))
    await run(3000)
    g.post = () => json({ error: 'the server is unreachable', code: 'unreachable' }, 502) // the gateway's own refusal
    q.start('archive', files(1))
    await run(3000)
    expect(q.runs.map((r) => r.failed[0])).toEqual([
      { name: 'f0.jpg', message: lost, unsure: true },
      { name: 'f0.jpg', message: lost, unsure: true },
      { name: 'f0.jpg', message: 'the server is unreachable' },
    ])
    g.post = null
    g.poll = () => json({ error: 'no such job', code: 'not_found' }, 404)
    q.start('archive', files(1))
    await run(3000)
    expect(q.runs.at(-1)!.failed[0]).toMatchObject({ unsure: true })
  })

  it('shows a job once when it is adopted while its own request is still unanswered', async () => {
    const g = gateway()
    g.advance = () => {}
    let answer!: () => void
    g.post = () => {
      const j: Job = { id: 'mine', kind: 'archive', state: 'running', created: '', items: [{ acct: 'oc', drive: 'p', path: '/f0.jpg', state: 'running', done: 0, total: 1 }] }
      g.jobs.push(j)
      return new Promise<Response>((r) => (answer = () => r(json(j, 202))))
    }
    const q = useArchiveQueue()
    const key = q.start('archive', files(1))
    await run(10)
    await q.adopt()
    answer()
    await run(10)
    expect(q.runs.map((r) => r.key)).toEqual([key])
  })

  it('does not adopt its own job from a list that arrives late', async () => {
    const g = gateway()
    const q = useArchiveQueue()
    let answer!: () => void
    g.list = () => {
      const stale = json({ jobs: [{ id: 'j1', kind: 'archive', state: 'running', created: '', items: [{ acct: 'oc', drive: 'p', path: '/f0.jpg', state: 'running', done: 0, total: 1 }] }] })
      return new Promise<Response>((r) => (answer = () => r(stale)))
    }
    const adopting = q.adopt()
    const key = q.start('archive', files(1))
    await run(2000) // sent and finished
    answer()
    await adopting
    expect(q.runs.map((r) => r.key)).toEqual([key])
  })

  it('names what an adopted job works on, never by its id', async () => {
    const g = gateway()
    g.items = [{ acct: 'oc', drive: 'p', id: 'ID1', originalPath: '/Photos/a.jpg' }]
    g.jobs.push({ id: 'r', kind: 'restore', state: 'running', created: '', items: ['ID1', 'ID2'].map((id) => ({ acct: 'oc', drive: 'p', id, state: 'queued', done: 0, total: 1 })) })
    g.advance = (j) => {
      j.state = 'done'
      Object.assign(j.items[0]!, { state: 'done', result: { path: '/Photos/a (restored).jpg' } })
      Object.assign(j.items[1]!, { state: 'failed', error: 'no such item' })
    }
    const q = useArchiveQueue()
    await q.adopt()
    await run(3000)
    expect(q.runs[0]!.notes).toEqual(['a.jpg was restored as a (restored).jpg'])
    expect(q.runs[0]!.failed).toEqual([{ name: 'an archived item', message: 'no such item' }])
  })

  it('lets an adopted rebuild go by itself, as nobody waits for it', async () => {
    const g = gateway()
    g.jobs.push({ id: 's', kind: 'rescan', state: 'running', created: '', items: [{ acct: 'oc', drive: 'p', state: 'queued', done: 0, total: 1 }] })
    const q = useArchiveQueue()
    await q.adopt()
    expect(q.runs).toHaveLength(1)
    await run(8000)
    expect(q.runs).toHaveLength(0)
    const key = q.start('rescan', [{ acct: 'oc', drive: 'p', name: 'OpenCloud' }])
    await run(30000)
    expect(q.runs.map((r) => r.key)).toEqual([key]) // one asked for here waits to be read
  })

  it('keeps no thumbnail for what will not be sent', async () => {
    const g = gateway()
    g.post = () => json({ error: 'busy', code: 'busy' }, 429)
    frames.mockResolvedValue('AAAA')
    const q = useArchiveQueue()
    const key = q.start('archive', [...files(1, { video: true }), ...files(1, { acct: 'nc', video: true })])
    await run(100)
    expect(framesHeld()).toBe(2)
    q.disconnected('oc')
    expect(framesHeld()).toBe(1)
    await q.cancel(key)
    expect(framesHeld()).toBe(0)

    let release!: (v: string) => void
    frames.mockImplementation(() => new Promise((r) => (release = r)))
    q.start('archive', files(1, { video: true }))
    await run(5000)
    q.disconnected('oc') // while its frame is being taken
    release('AAAA')
    await run(100)
    expect(framesHeld()).toBe(0)
  })
})
