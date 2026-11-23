import { defineStore } from 'pinia'

export interface UploadItem {
  id: number
  name: string
  fraction: number
}
let next = 1

/** The uploads in flight, for the progress panel. */
export const useUploads = defineStore('uploads', {
  state: () => ({ items: [] as UploadItem[] }),
  actions: {
    start(name: string): number {
      const id = next++
      this.items.push({ id, name, fraction: 0 })
      return id
    },
    progress(id: number, fraction: number) {
      const it = this.items.find((x) => x.id === id)
      if (it) it.fraction = fraction
    },
    finish(id: number) {
      setTimeout(() => (this.items = this.items.filter((x) => x.id !== id)), 1200)
    },
  },
})
