<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { archiveThumbUrl } from '@/api/urls'
import { storageName, type ArchivedItem } from '@/lib/archive'
import { baseOf, fmtDate, fmtSize, parentOf } from '@/lib/format'
import { vendorName } from '@/lib/groups'
import { storageOf } from '@/stores/archive'

// What is known about one archived item, in place of a preview: the original is in the storage.
const props = defineProps<{ item: ArchivedItem; vendor: string; canAct: boolean }>()
const emit = defineEmits<{ close: []; restore: []; remove: [] }>()
const name = computed(() => baseOf(props.item.originalPath))
const status = computed(() => {
  const i = props.item
  if (!i.onServer) return 'Archived: only in your storage'
  return i.serverPath && i.serverPath !== i.originalPath ? `Also on your server, as ${i.serverPath}` : 'Also on your server'
})
const rows = computed((): [string, string][] => {
  const i = props.item
  return [
    [i.takenAt ? 'Taken' : 'Changed', fmtDate(i.takenAt ?? i.modTime)],
    ['Folder', parentOf(i.originalPath)],
    ['Server', vendorName(props.vendor)],
    ['Size', fmtSize(i.size)],
    ['Archived', fmtDate(i.archivedAt)],
    ['Storage', storageName(storageOf(i.target))],
    ['Status', status.value],
  ]
})

const root = ref<HTMLElement>()
let before: HTMLElement | null = null
const escape = (ev: KeyboardEvent) => {
  if (ev.key === 'Escape' && !document.querySelector('dialog[open]')) emit('close')
}
onMounted(() => {
  before = document.activeElement as HTMLElement | null
  root.value?.focus()
  document.addEventListener('keydown', escape)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', escape)
  if (before?.isConnected) before.focus()
})
</script>

<template>
  <aside ref="root" tabindex="-1" :aria-label="name" class="card grid w-72 shrink-0 content-start gap-3 overflow-y-auto p-4 md:sticky md:top-0 md:self-start max-md:fixed max-md:inset-0 max-md:z-40 max-md:w-auto max-md:rounded-none">
    <div class="flex items-start gap-2">
      <h2 class="m-0 min-w-0 flex-1 break-words text-base font-semibold">{{ name }}</h2>
      <button type="button" class="iconbtn" aria-label="Close" title="Close (Esc)" @click="emit('close')">✕</button>
    </div>
    <img :src="archiveThumbUrl(item)" alt="" class="max-h-52 w-full rounded-lg bg-page object-contain" />
    <dl class="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
      <template v-for="[k, v] in rows" :key="k">
        <dt class="text-muted">{{ k }}</dt>
        <dd class="m-0 break-words">{{ v }}</dd>
      </template>
    </dl>
    <template v-if="canAct">
      <button type="button" class="btn btn-primary" :disabled="item.onServer" @click="emit('restore')">Restore</button>
      <p v-if="item.onServer" class="m-0 text-[13px] text-muted">It is already on your server.</p>
      <div class="mt-2 grid border-t border-line pt-3"><button type="button" class="btn !border-danger !text-danger" @click="emit('remove')">Delete from archive</button></div>
    </template>
  </aside>
</template>
