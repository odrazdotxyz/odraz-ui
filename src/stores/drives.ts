import { defineStore } from 'pinia'
import { api, unwrap } from '@/api/client'
import { CATEGORIES, categorySummary, drivesOf, sortDrives, type Category, type Drive } from '@/lib/groups'

export const useDrives = defineStore('drives', {
  state: () => ({ drives: [] as Drive[], errors: {} as Record<string, string>, loaded: false }),
  getters: {
    byId: (s) => (acct: string, id: string) => s.drives.find((d) => d.acct === acct && d.id === id),
    inCategory: (s) => (cat: Category) => drivesOf(s.drives, cat),
    summary: (s) => (cat: Category) => categorySummary(s.drives, cat),
    categories: () => CATEGORIES,
    /** False when every drive is read-only (a read-only gateway): then there is nowhere to copy or move to. */
    canWrite: (s) => s.drives.some((d) => !d.readOnly),
    /** One storage row per connected server: its personal drive's usage. */
    usage: (s) => (acct: string) => s.drives.find((d) => d.acct === acct && d.kind === 'personal'),
  },
  actions: {
    async refresh() {
      const res = await unwrap(api.GET('/api/v1/drives'))
      this.drives = sortDrives(res.drives ?? [])
      this.errors = res.errors ?? {}
      this.loaded = true
    },
    clear() {
      this.drives = []
      this.errors = {}
      this.loaded = false
    },
  },
})
