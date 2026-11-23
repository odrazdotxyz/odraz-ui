import { defineStore } from 'pinia'

export interface Toast {
  id: number
  message: string
  error: boolean
}
let next = 1

export const useToasts = defineStore('toasts', {
  state: () => ({ items: [] as Toast[] }),
  actions: {
    show(message: string, error = false) {
      const id = next++
      this.items.push({ id, message, error })
      setTimeout(() => this.dismiss(id), error ? 7000 : 3500)
    },
    fail(e: unknown) {
      this.show(e instanceof Error ? e.message : String(e), true)
    },
    dismiss(id: number) {
      this.items = this.items.filter((t) => t.id !== id)
    },
  },
})
