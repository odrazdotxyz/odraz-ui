import { defineStore } from 'pinia'
import { api, send, unwrap } from '@/api/client'

export type Mapping = { acct: string; drive: string; folder: string; hideInFiles: boolean }
export type Problem = { acct: string; drive: string; error: string }

/** The Photos folder chosen per drive (kept in each drive's own /.odraz/manifest.json, see the gateway docs). */
export const usePhotos = defineStore('photos', {
  state: () => ({ mappings: [] as Mapping[], problems: [] as Problem[], loaded: false }),
  getters: {
    mappingOf: (s) => (acct: string, drive: string) => s.mappings.find((m) => m.acct === acct && m.drive === drive),
  },
  actions: {
    async refresh() {
      const res = await unwrap(api.GET('/api/v1/photos/config'))
      this.mappings = (res.mappings ?? []) as Mapping[]
      this.problems = res.problems ?? []
      this.loaded = true
    },
    async setFolder(acct: string, drive: string, folder: string, hide: boolean) {
      const q = new URLSearchParams({ acct, drive, folder, hide: hide ? '1' : '0' })
      await send('PUT', `/api/v1/photos/folder?${q}`)
      await this.refresh()
    },
    async unset(acct: string, drive: string) {
      await send('DELETE', `/api/v1/photos/folder?${new URLSearchParams({ acct, drive })}`)
      await this.refresh()
    },
    clear() {
      this.mappings = []
      this.problems = []
      this.loaded = false
    },
  },
})
