import { defineStore } from 'pinia'
import { api, send, unwrap } from '@/api/client'
import type { Entry } from '@/apps/drive/browse'
import { useToasts } from './toasts'

declare global {
  interface Window {
    DocsAPI?: { DocEditor: new (id: string, config: Record<string, unknown>) => { destroyEditor(): void } }
  }
}

export interface EditorStatus {
  configured: boolean
  locked: boolean
  url?: string
  secretSet: boolean
  provider: string
  persistent: boolean
}
export interface EditorSession {
  id: string
  script: string
  mode: 'edit' | 'view'
  config: Record<string, unknown>
}

const loadScript = (src: string): Promise<void> =>
  new Promise((ok, no) => {
    if (document.querySelector(`script[data-editor="${src}"]`)) return ok()
    const el = document.createElement('script')
    el.src = src
    el.dataset.editor = src
    el.onload = () => ok()
    el.onerror = () => no(new Error('Could not load the editor from its server. Is it running, and is its address right?'))
    document.head.append(el)
  })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * The document editor: the setting that applies to this session, and the open document. Files of every server open
 * in the same editor and are saved back to where they came from (the gateway does the reading and writing).
 */
export const useEditor = defineStore('editor', {
  state: () => ({
    status: { configured: false, locked: false, secretSet: false, provider: 'onlyoffice', persistent: false } as EditorStatus,
    current: null as { entry: Entry; session: EditorSession } | null,
    saved: 0, // bumped when a save finished, so listings reload
    busy: false,
  }),
  actions: {
    async refresh() {
      try {
        this.status = (await unwrap(api.GET('/api/v1/editor'))) as EditorStatus
      } catch {
        this.status = { ...this.status, configured: false }
      }
    },
    async open(e: Entry) {
      if (this.busy || this.current) return
      this.busy = true
      const toasts = useToasts()
      try {
        const session = (await unwrap(api.POST('/api/v1/editor/session', { body: { acct: e.acct, drive: e.drive, path: e.path } }))) as EditorSession
        await loadScript(session.script)
        this.current = { entry: e, session }
      } catch (x) {
        const err = x as { status?: number; message: string }
        toasts.fail(err.status === 415 ? new Error('The editor cannot open this kind of file.') : x)
      } finally {
        this.busy = false
      }
    },
    /** Closing the editor: the editor reports the save about ten seconds later, so wait for it and say how it went. */
    async close() {
      const cur = this.current
      this.current = null
      if (!cur || cur.session.mode !== 'edit') return
      const toasts = useToasts()
      toasts.show(`Saving ${cur.entry.name}…`)
      for (let i = 0; i < 30; i++) {
        await sleep(2000)
        let st: { state: string; savedTo?: string; message?: string }
        try {
          st = await unwrap(api.GET('/api/v1/editor/session', { params: { query: { id: cur.session.id } } }))
        } catch {
          return
        }
        if (st.state === 'open') continue
        const n = cur.entry.name
        if (st.state === 'saved') toasts.show(`Saved ${n}`)
        else if (st.state === 'unchanged') toasts.show(`No changes to ${n}`)
        else if (st.state === 'conflict') toasts.show(`“${n}” changed while you were editing. Your version was saved as ${(st.savedTo ?? '').split('/').pop()}.`, true)
        else if (st.state === 'error') toasts.show(`Could not save ${n}${st.message ? ': ' + st.message : ''}`, true)
        this.saved++
        return
      }
      toasts.show(`Still saving ${cur.entry.name}. Refresh in a moment.`)
    },
    async saveOwn(url: string, secret: string) {
      await send('PUT', '/api/v1/editor', { body: JSON.stringify({ url, secret }), headers: { 'Content-Type': 'application/json' } })
    },
    async removeOwn() {
      await send('DELETE', '/api/v1/editor')
    },
    async check(): Promise<{ ok: boolean; error?: string }> {
      return unwrap(api.POST('/api/v1/editor/check'))
    },
  },
})
