import { computed, ref } from 'vue'
import type { Entry } from './browse'

export const keyOf = (e: Pick<Entry, 'acct' | 'drive' | 'path'>): string => `${e.acct}|${e.drive}|${e.path}`

/** The keys from `from` to `to` inclusive in the order shown (shift-click). Falls back to just `to`. */
export function rangeKeys(shown: Pick<Entry, 'acct' | 'drive' | 'path'>[], from: string | null, to: string): string[] {
  const keys = shown.map(keyOf)
  const a = from === null ? -1 : keys.indexOf(from)
  const b = keys.indexOf(to)
  if (a < 0 || b < 0) return [to]
  return keys.slice(Math.min(a, b), Math.max(a, b) + 1)
}

/** What is ticked in the listing, by key, plus the last one clicked (the anchor for shift-click ranges). */
export function useSelection(shown: () => Entry[]) {
  const picked = ref(new Map<string, Entry>())
  const anchor = ref<string | null>(null)
  const count = computed(() => picked.value.size)
  const isSelected = (e: Entry) => picked.value.has(keyOf(e))
  const clear = () => {
    picked.value = new Map()
    anchor.value = null
  }
  function toggle(e: Entry, shift = false) {
    const k = keyOf(e)
    const next = new Map(picked.value)
    if (shift && anchor.value !== null) {
      const on = !next.has(k)
      const list = shown()
      for (const key of rangeKeys(list, anchor.value, k)) {
        const hit = list.find((x) => keyOf(x) === key)
        if (!hit || hit.isSpace) continue
        if (on) next.set(key, hit)
        else next.delete(key)
      }
    } else if (next.has(k)) next.delete(k)
    else next.set(k, e)
    picked.value = next
    anchor.value = k
  }
  /** After a reload: what is no longer listed is no longer selected. */
  function prune(list: Entry[]) {
    const there = new Map(list.map((e) => [keyOf(e), e]))
    picked.value = new Map([...picked.value.keys()].flatMap((k) => (there.has(k) ? [[k, there.get(k)!] as const] : [])))
  }
  function selectAll() {
    const items = shown().filter((e) => !e.isSpace)
    picked.value = new Map(items.map((e) => [keyOf(e), e]))
  }
  return { picked, count, isSelected, toggle, selectAll, prune, clear, items: computed(() => [...picked.value.values()]) }
}
