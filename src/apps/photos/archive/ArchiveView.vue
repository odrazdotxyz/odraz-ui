<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { archivedIn, archiveFolder, type ArchivedFolder, type ArchivedItem } from '@/lib/archive'
import { baseOf, crumbsOf } from '@/lib/format'
import { useArchive } from '@/stores/archive'
import { useArchiveQueue } from '@/stores/archiveQueue'
import { useDrives } from '@/stores/drives'
import { useUi } from '@/stores/ui'
import type { Entry } from '../../drive/browse'
import { keyOf, useSelection } from '../../drive/selection'
import { deleteItems, ONE_STORAGE, restoreItems, spansStorages, type Picked } from './actions'
import ArchivePanel from './ArchivePanel.vue'
import ArchiveTile from './ArchiveTile.vue'
import ConnectDialog from './ConnectDialog.vue'
import ProgressStrip from './ProgressStrip.vue'

/** A tile as the selection knows it: an item's "path" is its id, as two items may come from one path. */
type Tile = Entry & { item?: ArchivedItem; folder?: ArchivedFolder }

const route = useRoute()
const router = useRouter()
const archive = useArchive()
const queue = useArchiveQueue()
const drives = useDrives()
const ui = useUi()

const error = ref('')
const open = ref('') // the key of the item in the panel

const loc = computed(() => {
  if (route.path !== '/photos/archive/f') return null
  const [acct, drive, path] = [route.query.acct, route.query.drive, route.query.path].map((v) => (typeof v === 'string' ? v : ''))
  return acct && drive && path ? { acct, drive, path } : null
})
const gallery = computed(() => !loc.value && ui.archiveView === 'gallery')
const vendor = (acct: string, drive: string) => drives.byId(acct, drive)?.vendor ?? ''
const itemTile = (i: ArchivedItem): Tile => ({ acct: i.acct, drive: i.drive, path: `#${i.id}`, name: baseOf(i.originalPath), isDir: false, size: i.size, vendor: vendor(i.acct, i.drive), item: i })
const shown = computed((): Tile[] => {
  if (gallery.value) return archive.items.map(itemTile)
  const at = archiveFolder(archive.items, loc.value)
  return [
    ...at.folders.map((f): Tile => ({ acct: f.acct, drive: f.drive, path: f.path, name: f.name, isDir: true, size: 0, vendor: vendor(f.acct, f.drive), folder: f })),
    ...at.items.map(itemTile),
  ]
})
const selection = useSelection(() => shown.value)
const picked = computed((): Picked => {
  const tiles = selection.items.value as Tile[]
  return { items: tiles.flatMap((t) => (t.item ? [t.item] : [])), folders: tiles.flatMap((t) => (t.folder ? [t.folder] : [])) }
})
const selected = computed(() => archivedIn(archive.items, picked.value))
const mixed = computed(() => spansStorages(selected.value))
const allThere = computed(() => selected.value.every((i) => i.onServer))
const canAct = computed(() => drives.canWrite)
const opened = computed(() => shown.value.find((t) => t.item && keyOf(t) === open.value))

async function load() {
  try {
    await archive.refresh()
    error.value = ''
  } catch (e) {
    error.value = (e as Error).message
  }
  selection.prune(shown.value)
}
async function restore(what: Picked) {
  if (await restoreItems(what)) selection.clear()
}
async function remove(what: Picked) {
  if (await deleteItems(what)) selection.clear()
}
const only = (i: ArchivedItem): Picked => ({ items: [i], folders: [] })

const folderTo = (f: { acct: string; drive: string; path: string }) => ({ path: '/photos/archive/f', query: { acct: f.acct, drive: f.drive, path: f.path } })
const openTile = (t: Tile) => (t.folder ? router.push(folderTo(t.folder)) : (open.value = keyOf(t)))
function setView(v: 'gallery' | 'folders') {
  ui.setArchiveView(v)
  if (route.path !== '/photos/archive') router.push('/photos/archive')
}
watch(
  () => [route.fullPath, ui.archiveView],
  () => {
    selection.clear()
    open.value = ''
  },
)

// what is restored or deleted shows: read again at most every two seconds, and when the work ends
let soon: ReturnType<typeof setTimeout> | undefined
watch(
  () => queue.revision,
  () => {
    soon ??= setTimeout(() => {
      soon = undefined
      load()
    }, 2000)
  },
)
watch(
  () => queue.busy,
  (busy) => !busy && load(),
)
const onKey = (ev: KeyboardEvent) => {
  if (ev.key === 'Escape' && selection.count.value && !open.value) selection.clear()
}
onMounted(() => {
  load()
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  clearTimeout(soon)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <section class="relative min-h-[60vh]">
    <ConnectDialog />
    <h1 class="m-0 mb-1 text-center text-lg font-semibold">Archive</h1>
    <p class="mb-3 mt-0 text-center text-[13px] text-muted">Pictures and videos kept in your storage.</p>
    <ProgressStrip />
    <nav v-if="loc" aria-label="Location" class="mb-3 flex flex-wrap items-center gap-1.5">
      <RouterLink to="/photos/archive">Archive</RouterLink>
      <template v-for="(c, n) in crumbsOf(loc.path)" :key="c.path">
        <span aria-hidden="true" class="text-muted">/</span>
        <b v-if="n === crumbsOf(loc.path).length - 1">{{ c.name }}</b>
        <RouterLink v-else :to="folderTo({ ...loc, path: c.path })">{{ c.name }}</RouterLink>
      </template>
    </nav>
    <div v-if="selection.count.value" class="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-selected px-3 py-2" role="toolbar" aria-label="Selection">
      <b>{{ selected.length }} {{ selected.length === 1 ? 'item' : 'items' }} selected</b>
      <span class="flex-1" />
      <button type="button" class="btn" :disabled="mixed || allThere" @click="restore(picked)">Restore</button>
      <button type="button" class="btn" :disabled="mixed" @click="remove(picked)">Delete from archive</button>
      <button type="button" class="iconbtn" aria-label="Clear selection" title="Clear selection (Esc)" @click="selection.clear()">✕</button>
    </div>
    <div v-else class="mb-4 flex justify-center">
      <div class="inline-flex overflow-hidden rounded-ui border border-line-strong" role="group" aria-label="Archive view">
        <button type="button" class="px-4 py-1.5 font-medium" :class="gallery ? 'bg-accent text-accent-ink' : 'bg-surface hover:bg-hover'" :aria-pressed="gallery" @click="setView('gallery')">Gallery</button>
        <button type="button" class="border-l border-line-strong px-4 py-1.5 font-medium" :class="!gallery ? 'bg-accent text-accent-ink' : 'bg-surface hover:bg-hover'" :aria-pressed="!gallery" @click="setView('folders')">Folders</button>
      </div>
    </div>
    <p v-if="selection.count.value && mixed" class="mb-2 text-[13px] text-muted">{{ ONE_STORAGE }}</p>
    <p v-if="error" role="alert" class="mb-2 rounded-md border border-danger px-3 py-2 text-danger">{{ error }}</p>
    <p v-for="(m, acct) in archive.errors" :key="acct" role="alert" class="mb-2 rounded-md border border-danger px-3 py-2 text-danger">{{ acct }}: {{ m }}</p>
    <p v-for="p in archive.problems" :key="p.acct + p.drive + p.path" class="mb-2 text-[13px] text-muted">{{ p.path }} could not be read: {{ p.error }}</p>
    <div class="flex gap-4">
      <div class="min-w-0 flex-1">
        <p v-if="!archive.loaded && !error" class="py-10 text-center text-muted">Loading…</p>
        <p v-else-if="archive.loaded && !shown.length" class="py-10 text-center text-muted">Nothing archived yet.</p>
        <div v-else role="list" aria-label="Archived pictures and videos" class="grid gap-3" style="grid-template-columns: repeat(auto-fill, minmax(150px, 1fr))">
          <ArchiveTile v-for="t in shown" :key="keyOf(t)" :item="t.item" :folder="t.folder" :vendor="t.vendor" :selected="selection.isSelected(t)" :selecting="selection.count.value > 0" :selectable="canAct" @open="openTile(t)" @toggle="(shift) => selection.toggle(t, shift)" />
        </div>
        <p v-if="archive.truncated" class="mt-3 text-[13px] text-muted">Showing the newest 5000.</p>
      </div>
      <ArchivePanel v-if="opened?.item" :key="open" :item="opened.item" :vendor="opened.vendor" :can-act="canAct" @close="open = ''" @restore="restore(only(opened.item))" @remove="remove(only(opened.item))" />
    </div>
  </section>
</template>
