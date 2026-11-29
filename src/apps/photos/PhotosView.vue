<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, unwrap } from '@/api/client'
import { zipUrl } from '@/api/urls'
import type { components } from '@/api/schema'
import { kindOf, type Kind } from '@/lib/kind'
import { useArchiveQueue } from '@/stores/archiveQueue'
import { chooseDrive, showPreview } from '@/stores/dialogs'
import { useDrives } from '@/stores/drives'
import { usePhotos } from '@/stores/photos'
import { useUi } from '@/stores/ui'
import Icon from '@/shell/Icon.vue'
import { useFileActions } from '../drive/actions'
import Breadcrumbs from '../drive/Breadcrumbs.vue'
import { byName, listFolder, type Entry } from '../drive/browse'
import NewMenu from '../drive/NewMenu.vue'
import type { Target } from '../drive/ops'
import SelectionBar from '../drive/SelectionBar.vue'
import { useSelection } from '../drive/selection'
import { archiveSelection } from './archive/archiveAction'
import ConnectDialog from './archive/ConnectDialog.vue'
import ProgressStrip from './archive/ProgressStrip.vue'
import { choosePhotosFolder } from './choose'
import PhotoTile from './PhotoTile.vue'

type Tile = Entry & { kind: Kind }

const route = useRoute()
const router = useRouter()
const drives = useDrives()
const photos = usePhotos()
const ui = useUi()

const items = ref<Tile[]>([])
const truncated = ref(false)
const loading = ref(true)
const errors = ref<string[]>([])
let seq = 0

const loc = computed(() => {
  if (route.path !== '/photos/f') return null
  const [acct, drive, path] = [route.query.acct, route.query.drive, route.query.path].map((v) => (typeof v === 'string' ? v : ''))
  return acct && drive ? { acct, drive, path: path || '/' } : null
})
const gallery = computed(() => !loc.value && ui.photoView === 'gallery')
const drive = computed(() => (loc.value ? drives.byId(loc.value.acct, loc.value.drive) : undefined))
const shown = computed(() => items.value.filter((e) => !e.name.startsWith('.')))
const selection = useSelection(() => shown.value)
const isRO = (e: Pick<Entry, 'acct' | 'drive'>) => !!drives.byId(e.acct, e.drive)?.readOnly
const tag = (e: components['schemas']['Entry'], acct: string, dv: string): Tile => {
  const vendor = drives.byId(acct, dv)?.vendor ?? ''
  const t = { ...e, acct, drive: dv, vendor } as Entry
  return { ...t, kind: kindOf(t) }
}

/** `keep`: the same view read again, while work goes on: the selection stays and nothing flashes. */
async function load(keep = false) {
  const mine = ++seq
  if (!keep) {
    loading.value = true
    selection.clear()
  }
  errors.value = []
  try {
    if (!photos.mappings.length) {
      items.value = []
    } else if (loc.value) {
      const { acct, drive: dv, path } = loc.value
      const r = await listFolder(acct, dv, path)
      if (mine !== seq) return
      items.value = r.entries.map((e) => tag(e, acct, dv)).filter((t) => t.kind !== 'other').sort(byName)
    } else if (gallery.value) {
      const r = await unwrap(api.GET('/api/v1/photos'))
      if (mine !== seq) return
      items.value = (r.items ?? []).map((p) => ({ ...p, isDir: false, kind: p.kind as Kind }) as Tile)
      truncated.value = !!r.truncated
      Object.entries(r.errors ?? {}).forEach(([k, v]) => errors.value.push(`${k}: ${v}`))
    } else {
      // Folders view, top level: what is INSIDE the chosen folders (merged); the chosen folders themselves are skipped.
      const res = await Promise.allSettled(photos.mappings.map((m) => listFolder(m.acct, m.drive, m.folder).then((r) => r.entries.map((e) => tag(e, m.acct, m.drive)))))
      if (mine !== seq) return
      res.forEach((r, i) => {
        if (r.status === 'rejected' && (r.reason as { status?: number }).status !== 401) errors.value.push(`${photos.mappings[i]!.folder}: ${(r.reason as Error).message}`)
      })
      items.value = res.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter((t) => t.kind !== 'other').sort(byName)
    }
  } catch (e) {
    if (mine !== seq) return
    items.value = []
    errors.value = [(e as Error).message]
    if (loc.value) router.replace('/photos')
  } finally {
    if (mine === seq) {
      loading.value = false
      selection.prune(shown.value)
    }
  }
}

// ---- adding ----
const canAdd = computed(() => photos.mappings.length > 0 && (loc.value ? !drive.value?.readOnly : true))
async function pickTarget(title: string): Promise<Target | null> {
  if (loc.value) return { acct: loc.value.acct, drive: loc.value.drive, dir: loc.value.path }
  const ms = photos.mappings.filter((m) => drives.byId(m.acct, m.drive))
  if (!ms.length) return null
  const d = ms.length === 1 ? drives.byId(ms[0]!.acct, ms[0]!.drive)! : await chooseDrive({ title, drives: ms.map((m) => drives.byId(m.acct, m.drive)!) })
  const m = d && ms.find((x) => x.acct === d.acct && x.drive === d.id)
  return m ? { acct: m.acct, drive: m.drive, dir: m.folder } : null
}
const actions = useFileActions({ reload: () => load(), selection })
const newFolder = async () => actions.newFolder(await pickTarget('Create the folder on'))
const upload = async (list: File[]) => {
  if (canAdd.value && list.length) actions.upload(list, await pickTarget('Upload to'))
}
const fileInput = ref<HTMLInputElement>()
const onPicked = () => {
  const f = [...(fileInput.value?.files ?? [])]
  if (fileInput.value) fileInput.value.value = ''
  upload(f)
}
const dropping = ref(false)
let depth = 0
const hasFiles = (ev: DragEvent) => !!ev.dataTransfer?.types.includes('Files')
const onDragEnter = (ev: DragEvent) => {
  if (!canAdd.value || !hasFiles(ev)) return
  ev.preventDefault()
  depth++
  dropping.value = true
}
const onDragLeave = () => {
  if (--depth <= 0) {
    depth = 0
    dropping.value = false
  }
}
const onDrop = (ev: DragEvent) => {
  if (!ev.dataTransfer?.files.length) return
  ev.preventDefault()
  depth = 0
  dropping.value = false
  upload([...ev.dataTransfer.files])
}

function open(t: Tile) {
  if (t.kind === 'dir') router.push({ path: '/photos/f', query: { acct: t.acct, drive: t.drive, path: t.path } })
  else showPreview(t)
}
function setView(v: 'gallery' | 'folders') {
  ui.setPhotoView(v)
  if (route.path !== '/photos') router.push('/photos')
  else load()
}

// ---- archiving ----
const queue = useArchiveQueue()
const canArchive = computed(() => selection.items.value.every((e) => drives.byId(e.acct, e.drive)?.kind === 'personal' && !isRO(e)))
async function archive() {
  const picked = selection.items.value.map((e) => ({ acct: e.acct, drive: e.drive, path: e.path, name: e.name, size: e.size, isDir: e.isDir, mime: e.mime }))
  if (await archiveSelection(picked)) selection.clear()
}
// what is archived leaves the listing: read again at most every two seconds, and when the work ends
let soon: ReturnType<typeof setTimeout> | undefined
watch(
  () => queue.revision,
  () => {
    soon ??= setTimeout(() => {
      soon = undefined
      load(true)
    }, 2000)
  },
)
watch(
  () => queue.busy,
  (busy) => !busy && load(true),
)
onBeforeUnmount(() => clearTimeout(soon))

watch(
  () => [route.fullPath, photos.mappings.length, drives.drives.length],
  () => load(),
)
onMounted(() => load())
const onKey = (ev: KeyboardEvent) => {
  if (ev.key === 'Escape' && selection.count.value) selection.clear()
}
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
const selectedReadOnly = computed(() => selection.items.value.some((e) => isRO(e)))
</script>

<template>
  <section class="relative min-h-[60vh]" @dragenter="onDragEnter" @dragover="(ev) => hasFiles(ev) && ev.preventDefault()" @dragleave="onDragLeave" @drop="onDrop">
    <ConnectDialog />
    <div v-if="dropping" class="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl border-2 border-dashed border-accent bg-[var(--scrim)] text-lg font-semibold text-white">Drop pictures to upload</div>
    <input ref="fileInput" type="file" multiple hidden accept="image/*,video/*" @change="onPicked" />

    <!-- nothing chosen yet -->
    <div v-if="photos.loaded && !photos.mappings.length" class="card mx-auto mt-10 grid max-w-md justify-items-center gap-3 p-8 text-center">
      <span class="grid h-14 w-14 place-items-center rounded-full bg-selected text-accent"><Icon name="image" :size="28" /></span>
      <h1 class="m-0 text-lg font-semibold">Choose your photos folder</h1>
      <p class="m-0 text-muted">Pick the folder where your pictures and videos live. Photos then shows just the pictures and videos from it, from every server you have connected. Nothing is moved or renamed.</p>
      <button type="button" class="btn btn-primary" @click="choosePhotosFolder()"><Icon name="folder" /> Choose folder…</button>
      <p v-if="photos.problems.length" class="m-0 text-[13px] text-muted">A server has a <code>.odraz/manifest.json</code> this page cannot read (invalid, or written by a newer client). It is left untouched.</p>
    </div>

    <template v-else>
      <h1 v-if="!loc" class="sr-only">Photos</h1>
      <ProgressStrip />
      <Breadcrumbs v-if="loc" root-label="Photos" root-to="/photos" folder-path="/photos/f" :drive="drive ? { acct: drive.acct, id: drive.id, name: drive.name } : null" :path="loc.path" />
      <SelectionBar v-if="selection.count.value" :count="selection.count.value" :read-only="selectedReadOnly" :zip-href="zipUrl(selection.items.value)" @move="actions.moveCopy('move', selection.items.value)" @copy="actions.moveCopy('copy', selection.items.value)" @remove="actions.remove(selection.items.value)" @clear="selection.clear()">
        <button v-if="drives.canWrite" type="button" class="btn" :disabled="!canArchive" @click="archive"><Icon name="archive" /> Archive</button>
      </SelectionBar>
      <div v-else class="mb-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div><NewMenu :disabled="!canAdd" @folder="newFolder" @upload="fileInput?.click()" /></div>
        <div class="inline-flex overflow-hidden rounded-ui border border-line-strong" role="group" aria-label="Photos view">
          <button type="button" class="px-4 py-1.5 font-medium" :class="gallery ? 'bg-accent text-accent-ink' : 'bg-surface hover:bg-hover'" :aria-pressed="gallery" @click="setView('gallery')">Gallery</button>
          <button type="button" class="border-l border-line-strong px-4 py-1.5 font-medium" :class="!gallery ? 'bg-accent text-accent-ink' : 'bg-surface hover:bg-hover'" :aria-pressed="!gallery" @click="setView('folders')">Folders</button>
        </div>
        <div />
      </div>
      <p v-if="selection.count.value && drives.canWrite && !canArchive" class="mb-2 text-[13px] text-muted">Only pictures on your own writable drive can be archived.</p>
      <p v-for="m in errors" :key="m" role="alert" class="mb-2 rounded-md border border-danger px-3 py-2 text-danger">{{ m }}</p>
      <p v-if="loading" class="py-10 text-center text-muted">Loading…</p>
      <p v-else-if="!shown.length" class="py-10 text-center text-muted">{{ gallery ? 'No pictures or videos in your photo folders yet.' : 'No pictures or videos here yet.' }}{{ canAdd ? ' Drop some here to upload.' : '' }}</p>
      <div v-else role="list" :aria-label="loc ? 'Pictures and folders' : gallery ? 'All pictures and videos' : 'Folders'" class="grid gap-3" style="grid-template-columns: repeat(auto-fill, minmax(150px, 1fr))">
        <PhotoTile v-for="t in shown" :key="`${t.acct}|${t.drive}|${t.path}`" :entry="t" :selected="selection.isSelected(t)" :selecting="selection.count.value > 0" :read-only="isRO(t)" @open="open(t)" @toggle="(shift) => selection.toggle(t, shift)" @rename="actions.rename(t)" @move="actions.moveCopy('move', [t])" @remove="actions.remove([t])" />
      </div>
      <p v-if="gallery && truncated" class="mt-3 text-[13px] text-muted">Showing the first {{ items.length }} items.</p>
    </template>
  </section>
</template>
