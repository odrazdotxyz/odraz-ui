import { defineStore } from 'pinia'
import { api, unwrap } from '@/api/client'
import type { components } from '@/api/schema'
import { sameStorage, storageName, type ArchivedItem, type Storage } from '@/lib/archive'
import { forgetTargets, saveTarget, savedTarget, type DriveRef, type TargetForm } from '@/lib/remember'
import { useToasts } from './toasts'

type Target = components['schemas']['ArchiveTarget']
export type DriveTarget = Storage & DriveRef
/** The connect form that is asked for, and why. */
export type Prompt = { reason: string; prefill: Partial<TargetForm>; need?: Storage; submit?: string }

/** A storage as the gateway spells it, where an empty part is left out. */
export const storageOf = (s: { endpoint?: string; bucket?: string; prefix?: string }): Storage => ({ endpoint: s.endpoint ?? '', bucket: s.bucket ?? '', prefix: s.prefix ?? '' })

let generation = 0 // grows when the session's data is dropped: answers to older requests are ignored
let answer: ((ok: boolean) => void) | null = null
let changes = 0 // of the connected storage: an older question's answer does not undo a newer one
let reconnecting: Promise<void> | null = null

/**
 * Changing or removing the storage ends its jobs. Another tab of this session may have started some, so the gateway is
 * asked, not only this page's queue.
 */
async function nothingUnfinished(): Promise<void> {
  const { jobs } = await unwrap(api.GET('/api/v1/archive/jobs'))
  if (jobs?.some((j) => j.state === 'queued' || j.state === 'running')) throw new Error('Wait for the current work to finish, or cancel it.')
}

/** What is archived, and the storage connected to this session. */
export const useArchive = defineStore('archive', {
  state: () => ({
    items: [] as ArchivedItem[],
    problems: [] as { acct: string; drive: string; path: string; error: string }[],
    errors: {} as Record<string, string>,
    targets: [] as DriveTarget[],
    truncated: false,
    target: null as Target | null,
    loaded: false,
    prompt: null as Prompt | null,
  }),
  actions: {
    async refreshItems() {
      const mine = generation
      const r = await unwrap(api.GET('/api/v1/archive/items'))
      if (mine !== generation) return
      this.items = r.items ?? []
      this.problems = r.problems ?? []
      this.errors = r.errors ?? {}
      this.targets = r.targets ?? []
      this.truncated = !!r.truncated
      this.loaded = true
    },
    async refreshTarget() {
      const mine = generation
      const before = changes
      const t = await unwrap(api.GET('/api/v1/archive/target'))
      if (mine === generation && before === changes) this.target = t
    },
    async refresh() {
      await Promise.all([this.refreshItems(), this.refreshTarget()])
    },
    /** Connects a storage; the gateway keeps it only if it works. It is then remembered or forgotten as asked. */
    async connect(form: TargetForm, remember: boolean, drives: DriveRef[]) {
      const mine = generation
      const { pathStyle, ...rest } = form
      const body = { ...rest, endpoint: rest.endpoint.trim(), bucket: rest.bucket.trim(), ...(pathStyle ? { pathStyle } : {}) }
      await nothingUnfinished()
      const previous = this.target?.configured ? [storageOf(this.target)] : []
      let t: Target
      try {
        t = await unwrap(api.PUT('/api/v1/archive/target', { body }))
      } catch (e) {
        // Whatever answered must not make the page repeat the keys.
        const err = e as Error
        // (anything shorter than a real key would only cut words apart)
        for (const secret of [form.secretAccessKey, form.accessKeyId]) if (secret.length >= 5) err.message = err.message.replaceAll(secret, '…')
        throw err
      }
      if (mine !== generation) return
      changes++
      this.target = t
      if (remember) saveTarget(drives, form)
      else forgetTargets(drives, [...previous, storageOf(t)]) // an older one must not come back by itself
      await this.refreshItems().catch(() => {}) // which items are in the connected storage
    },
    async check() {
      this.target = await unwrap(api.POST('/api/v1/archive/target/check'))
    },
    async remove(drives: DriveRef[]) {
      // forgotten first, so that nothing sends it again while the gateway is asked
      changes++
      await nothingUnfinished()
      forgetTargets(drives, this.target?.configured ? [storageOf(this.target)] : [])
      const t = await unwrap(api.DELETE('/api/v1/archive/target'))
      changes++
      this.target = t
      await this.refreshItems().catch(() => {})
    },
    /** After sign-in: sends the remembered connection if the gateway has none. */
    autoConnect(drives: DriveRef[]): Promise<void> {
      // a second caller waits for the same attempt; its failure is the first caller's to report
      if (reconnecting) return reconnecting.catch(() => {})
      reconnecting = (async () => {
        if (!savedTarget(drives)) return
        const before = changes
        await this.refreshTarget()
        // connected or removed meanwhile: what the person did stands
        const saved = savedTarget(drives)
        if (before === changes && !this.target?.configured && saved && saved !== 'differ') await this.connect(saved, true, drives)
      })().finally(() => (reconnecting = null))
      return reconnecting
    },
    prefill(need?: Storage): Partial<TargetForm> {
      const from = need ?? this.targets[0]
      return from ? storageOf(from) : {}
    },
    /** True once a storage (the one `need`ed, if given) is connected; asks for it if it is not. */
    async ensureConnected(reason: string, need?: Storage, submit?: string): Promise<boolean> {
      const mine = generation
      const page = location.hash
      await this.refreshTarget()
      if (!this.target?.configured) await this.refreshItems().catch(() => {}) // for what the drives name
      if (mine !== generation || location.hash !== page) return false
      if (this.target?.configured && (!need || sameStorage(need, storageOf(this.target)))) return true
      answer?.(false)
      this.prompt = { reason, need, submit, prefill: this.prefill(need) }
      return new Promise<boolean>((resolve) => (answer = resolve))
    },
    answerPrompt(ok: boolean) {
      const need = this.prompt?.need
      if (ok && need && !(this.target?.configured && sameStorage(need, storageOf(this.target)))) {
        useToasts().show(`That is another storage. These items are kept in ${storageName(need)}.`, true)
        ok = false
      }
      const r = answer
      answer = null
      this.prompt = null
      r?.(ok)
    },
    clear() {
      generation++
      reconnecting = null
      this.answerPrompt(false)
      this.$reset()
    },
  },
})
