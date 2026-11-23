import { defineStore } from 'pinia'
import type { Entry } from '@/apps/drive/browse'
import type { Drive } from '@/lib/groups'

/** What the dialog host can show. Each request resolves a promise with the answer, or null when dismissed. */
export type DialogRequest =
  | { kind: 'text'; title: string; label: string; value?: string; ok?: string }
  | { kind: 'confirm'; title: string; message: string; ok: string; danger?: boolean }
  | { kind: 'drive'; title: string; drives: Drive[]; preferred?: { acct: string; drive: string } }
  | { kind: 'folder'; title: string; drives: Drive[]; start?: { acct: string; drive: string }; startDir?: string; ok: (dir: string, drive: Drive) => string; allowRoot?: boolean; hideOption?: boolean }
  | { kind: 'preview'; entry: Entry }

let resolver: ((v: unknown) => void) | null = null

export const useDialogs = defineStore('dialogs', {
  state: () => ({ current: null as DialogRequest | null }),
  actions: {
    ask<T>(req: DialogRequest): Promise<T | null> {
      resolver?.(null) // a dialog already open is dismissed
      this.current = req
      return new Promise<T | null>((resolve) => {
        resolver = resolve as (v: unknown) => void
      })
    },
    answer(v: unknown) {
      const r = resolver
      resolver = null
      this.current = null
      r?.(v)
    },
  },
})

export const askText = (o: Omit<Extract<DialogRequest, { kind: 'text' }>, 'kind'>) => useDialogs().ask<string>({ kind: 'text', ...o })
export const confirmBox = async (o: Omit<Extract<DialogRequest, { kind: 'confirm' }>, 'kind'>) => (await useDialogs().ask<boolean>({ kind: 'confirm', ...o })) === true
export const chooseDrive = (o: Omit<Extract<DialogRequest, { kind: 'drive' }>, 'kind'>) => useDialogs().ask<Drive>({ kind: 'drive', ...o })
export const chooseFolder = (o: Omit<Extract<DialogRequest, { kind: 'folder' }>, 'kind'>) => useDialogs().ask<{ drive: Drive; folder: string; hide: boolean }>({ kind: 'folder', ...o })
export const showPreview = (entry: Entry) => useDialogs().ask<void>({ kind: 'preview', entry })
