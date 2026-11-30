import { defineStore } from 'pinia'
import { api, ApiError, unwrap } from '@/api/client'
import type { components } from '@/api/schema'
import { fileUrl } from '@/api/urls'
import { baseOf } from '@/lib/format'
import { videoFrame } from '@/lib/videoFrame'

/**
 * Archiving, restoring, deleting and rebuilding. The page queues what it was asked to do and sends it to the gateway
 * as jobs, one at a time, which keeps within the gateway's limits on jobs and waiting thumbnails. What has not been
 * sent lives only in this page.
 */
export type Verb = 'archive' | 'restore' | 'delete' | 'rescan'
export type Unit = { acct: string; drive: string; name: string; path?: string; id?: string; originalPath?: string; video?: boolean; keepsFile?: boolean }
export type Run = {
  key: number
  verb: Verb
  total: number
  done: number
  /** `unsure`: it is not known whether this was done. */
  failed: { name: string; message: string; unsure?: boolean }[]
  notes: string[]
  current: { name: string; stage: string } | null
  state: 'waiting' | 'running' | 'done' | 'cancelled'
  results: unknown[]
  /** Not yet sent. */
  pending: Unit[]
  /** The job at the gateway, with the units in the order of its items and which of them are accounted for. */
  job: { id: string; units: Unit[]; settled: boolean[] } | null
  /** Taken up from the gateway: nobody here asked for its result. */
  adopted?: boolean
}

type Job = components['schemas']['ArchiveJob']

const MAX_ITEMS = 500
const MAX_VIDEOS = 20
const MAX_THUMB = 2 * 1024 * 1024
const MAX_THUMBS = 8 * 1024 * 1024
const POLL_MS = 1000
const BUSY_MS = 3000
const GONE_AFTER_MS = 4000

let generation = 0 // grows on clear(): whatever was under way then does nothing more
let nextKey = 1
let pumping = -1 // the generation whose loop is running
const frames = new Map<Unit, string | null>() // thumbnails taken for units not yet sent
const waiters = new Map<number, ((r: Run) => void)[]>()
const taken = new Set<string>() // the ids of the gateway's jobs that have a run here

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const active = (r: Run) => r.state === 'waiting' || r.state === 'running'
const decoded = (base64: string) => Math.floor((base64.length * 3) / 4)
const drop = (units: Unit[]) => units.forEach((u) => frames.delete(u))
/** How many thumbnails are waiting to be sent. */
export const framesHeld = () => frames.size

/** The names of archived items, for jobs that were started before this page was loaded. */
async function itemsById() {
  const r = await unwrap(api.GET('/api/v1/archive/items')).catch(() => null)
  return new Map((r?.items ?? []).map((i) => [`${i.acct}|${i.drive}|${i.id}`, i]))
}

export const useArchiveQueue = defineStore('archiveQueue', {
  state: () => ({ runs: [] as Run[], revision: 0 }),
  getters: {
    busy: (s) => s.runs.some(active),
    unsent: (s) => s.runs.some((r) => active(r) && r.pending.length > 0),
  },
  actions: {
    start(verb: Verb, units: Unit[]): number {
      const key = nextKey++
      this.runs.push({ key, verb, total: units.length, done: 0, failed: [], notes: [], current: null, state: 'waiting', results: [], pending: [...units], job: null })
      void this.pump()
      return key
    },
    byKey(key: number): Run | undefined {
      return this.runs.find((r) => r.key === key)
    },
    /** The run once nothing more will happen to it. */
    finished(key: number): Promise<Run> {
      const r = this.byKey(key)
      if (r && !active(r)) return Promise.resolve(r)
      return new Promise((resolve) => waiters.set(key, [...(waiters.get(key) ?? []), resolve]))
    },
    dismiss(key: number) {
      this.runs = this.runs.filter((r) => r.key !== key || active(r))
    },
    async cancel(key: number) {
      const run = this.byKey(key)
      if (!run || !active(run)) return
      drop(run.pending)
      run.pending = []
      const job = run.job
      this.end(run, 'cancelled')
      if (!job) return
      const mine = generation
      try {
        const j = await unwrap(api.DELETE('/api/v1/archive/jobs/{id}', { params: { path: { id: job.id } } }))
        if (mine === generation) this.account(run, j)
      } catch {
        /* the job is gone, or the gateway unreachable: it ends on its own */
      }
      run.job = null
    },
    /** A server was disconnected: nothing more is sent for it. The gateway ends its jobs itself. */
    disconnected(acct: string) {
      for (const run of this.runs.filter(active)) {
        const gone = run.pending.filter((u) => u.acct === acct)
        for (const u of gone) run.failed.push({ name: u.name, message: 'The server was disconnected.' })
        drop(gone)
        run.pending = run.pending.filter((u) => u.acct !== acct)
      }
    },
    /** Takes up the jobs the gateway still has, as after a reload. */
    async adopt() {
      const mine = generation
      const { jobs } = await unwrap(api.GET('/api/v1/archive/jobs'))
      const open = jobs.filter((j) => (j.state === 'queued' || j.state === 'running') && !taken.has(j.id))
      const known = open.some((j) => j.items.some((i) => i.id)) ? await itemsById() : null
      if (mine !== generation) return
      for (const j of open.reverse()) {
        if (taken.has(j.id)) continue // sent from here while the list was on its way
        taken.add(j.id)
        const units: Unit[] = j.items.map((i) => {
          const originalPath = i.path ?? known?.get(`${i.acct}|${i.drive}|${i.id}`)?.originalPath
          const name = originalPath ? baseOf(originalPath) : j.kind === 'rescan' ? 'archive list' : 'an archived item'
          return { acct: i.acct, drive: i.drive, path: i.path, id: i.id, name, originalPath }
        })
        const key = nextKey++
        this.runs.push({ key, verb: j.kind, total: units.length, done: 0, failed: [], notes: [], current: null, state: 'running', results: [], pending: [], job: { id: j.id, units, settled: [] }, adopted: true })
        this.account(this.byKey(key)!, j)
      }
      void this.pump()
    },
    clear() {
      generation++
      frames.clear()
      taken.clear()
      for (const run of this.runs.filter(active)) this.end(run, 'cancelled')
      this.$reset()
    },

    // ---- the work ----
    end(run: Run, state: 'done' | 'cancelled') {
      run.state = state
      run.current = null
      waiters.get(run.key)?.forEach((resolve) => resolve(run))
      waiters.delete(run.key)
      // A run with nothing to report goes by itself; a rebuild's result is for whoever asked.
      if (!run.failed.length && !run.notes.length && (run.verb !== 'rescan' || run.adopted)) {
        const mine = generation
        setTimeout(() => mine === generation && this.dismiss(run.key), GONE_AFTER_MS)
      }
    },
    /** Counts what a job says about its items, each once. */
    account(run: Run, j: Job) {
      const job = run.job
      if (!job) return
      const over = j.state === 'done' || j.state === 'cancelled'
      let current: Run['current'] = null
      j.items.forEach((it, i) => {
        const unit = job.units[i]
        if (!unit || job.settled[i]) return
        if (it.state === 'running') current ??= { name: unit.name, stage: it.stage ?? 'preparing' }
        if (it.state === 'done') {
          run.done++
          const result = it.result as { path?: string } | undefined
          if (result) run.results.push(result)
          if (j.kind === 'restore' && result?.path && unit.originalPath && result.path !== unit.originalPath) run.notes.push(`${unit.name} was restored as ${baseOf(result.path)}`)
        } else if (it.state === 'failed') run.failed.push({ name: unit.name, message: it.error ?? 'It failed.' })
        else if (run.state === 'cancelled') return
        else if (it.state === 'cancelled' || over) run.failed.push({ name: unit.name, message: 'It was stopped.' })
        else return
        job.settled[i] = true
        this.revision++
      })
      if (run.state !== 'cancelled') run.current = current
    },
    async poll(run: Run) {
      const mine = generation
      const job = run.job!
      try {
        const j = await unwrap(api.GET('/api/v1/archive/jobs/{id}', { params: { path: { id: job.id } } }))
        if (mine !== generation || run.job?.id !== job.id) return
        this.account(run, j)
        if (j.state === 'done' || j.state === 'cancelled') run.job = null
      } catch (e) {
        if (mine !== generation || run.job?.id !== job.id) return
        if (!(e instanceof ApiError && e.status === 404)) return // asked again at the next turn
        job.units.forEach((u, i) => !job.settled[i] && run.failed.push({ name: u.name, message: 'The gateway no longer has this job.', unsure: true }))
        run.job = null
      }
    },
    /** The next units of a run that fit in one job, with the frames of its videos. */
    async batch(run: Run, mine: number): Promise<Unit[]> {
      const out: Unit[] = []
      let videos = 0
      let bytes = 0
      for (const unit of [...run.pending]) {
        if (out.length === MAX_ITEMS) break
        if (run.verb === 'archive' && unit.video) {
          if (videos === MAX_VIDEOS) break
          if (!frames.has(unit)) {
            run.current = { name: unit.name, stage: 'preparing' }
            const frame = await videoFrame(fileUrl({ acct: unit.acct, drive: unit.drive, path: unit.path! }, { inline: true }))
            if (mine !== generation || run.state === 'cancelled') return []
            if (!run.pending.includes(unit)) continue // its server went meanwhile
            frames.set(unit, frame && decoded(frame) <= MAX_THUMB ? frame : null)
          }
          const size = decoded(frames.get(unit) ?? '')
          if (out.length && bytes + size > MAX_THUMBS) break
          videos++
          bytes += size
        }
        out.push(unit)
      }
      return out.filter((u) => run.pending.includes(u)) // a server may have gone meanwhile
    },
    /** Sends the next job of a run. Returns how long to wait before looking again. */
    async submit(run: Run): Promise<number> {
      const mine = generation
      run.state = 'running'
      const units = await this.batch(run, mine)
      if (mine !== generation || run.state !== 'running' || !units.length) return 0
      const items = units.map((u) => {
        const at = { acct: u.acct, drive: u.drive }
        if (run.verb === 'archive') {
          const thumbnail = frames.get(u)
          return { ...at, path: u.path, ...(thumbnail ? { thumbnail } : {}) }
        }
        if (run.verb === 'rescan') return at
        return { ...at, id: u.id, ...(run.verb === 'delete' ? { keepsFile: !!u.keepsFile } : {}) }
      })
      const sent = () => {
        drop(units)
        run.pending = run.pending.filter((u) => !units.includes(u))
      }
      try {
        const j = await unwrap(api.POST('/api/v1/archive/jobs', { body: { kind: run.verb, items } }))
        if (mine !== generation) return 0
        // the list of jobs may have shown this one before its request was answered
        taken.add(j.id)
        this.runs = this.runs.filter((r) => r.key === run.key || r.job?.id !== j.id)
        if (this.byKey(run.key)?.state !== 'running') {
          // cancelled while the request was on its way
          await api.DELETE('/api/v1/archive/jobs/{id}', { params: { path: { id: j.id } } }).catch(() => {})
          return 0
        }
        sent()
        run.job = { id: j.id, units, settled: [] }
        return POLL_MS
      } catch (e) {
        if (mine !== generation || run.state !== 'running') return 0
        if (e instanceof ApiError && e.code === 'busy') return BUSY_MS
        sent()
        // Only the gateway, or a refusal on the way to it, says that the job was not taken.
        const refused = e instanceof ApiError && (!!e.code || e.status < 500)
        const why = refused ? { message: e.message } : { message: 'No answer came from the gateway, so this may or may not have been done.', unsure: true }
        for (const u of units) run.failed.push({ name: u.name, ...why })
        return 0
      }
    },
    async pump() {
      const mine = generation
      if (pumping === mine) return
      pumping = mine
      let wait = 0
      while (mine === generation && this.busy) {
        if (wait) await sleep(wait)
        if (mine !== generation) break
        wait = POLL_MS
        for (const run of this.runs.filter((r) => active(r) && r.job)) await this.poll(run)
        if (mine !== generation) break
        if (!this.runs.some((r) => active(r) && r.job)) {
          const next = this.runs.find((r) => active(r) && r.pending.length)
          if (next) wait = await this.submit(next)
        }
        if (mine !== generation) break
        for (const run of this.runs.filter((r) => active(r) && !r.job && !r.pending.length)) this.end(run, 'done')
      }
      if (pumping === mine) pumping = -1
    },
  },
})
