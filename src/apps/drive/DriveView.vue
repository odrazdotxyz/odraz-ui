<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { zipUrl } from '@/api/urls'
import { categoryOfKind, drivesOf, isCategory, type Category } from '@/lib/groups'
import { useDrives } from '@/stores/drives'
import { useEditor } from '@/stores/editor'
import { opensInEditorOnClick } from './editable'
import { usePhotos } from '@/stores/photos'
import { chooseDrive, showPreview } from '@/stores/dialogs'
import Icon from '@/shell/Icon.vue'
import Breadcrumbs from './Breadcrumbs.vue'
import { isHidden, listFolder, loadCategory, byName, type Entry } from './browse'
import FileTable from './FileTable.vue'
import NewMenu from './NewMenu.vue'
import SelectionBar from './SelectionBar.vue'
import { useFileActions } from './actions'
import type { Target } from './ops'
import { useSelection } from './selection'

const route = useRoute()
const router = useRouter()
const drives = useDrives()
const photos = usePhotos()
const editor = useEditor()

const entries = ref<Entry[]>([])
const loading = ref(true)
const errors = ref<string[]>([])
const showHidden = ref(false)
let seq = 0

/** Where we are: a folder (acct, drive, path from the URL) or the top of a category. */
const loc = computed(() => {
  if (route.path !== '/drive/f') return null
  const q = route.query
  const [acct, drive, path] = [q.acct, q.drive, q.path].map((v) => (typeof v === 'string' ? v : ''))
  return acct && drive ? { acct, drive, path: path || '/' } : null
})
const cat = computed<Category>(() => {
  if (loc.value) return categoryOfKind(drives.byId(loc.value.acct, loc.value.drive)?.kind ?? 'other')
  const c = route.params.cat
  return isCategory(c) ? c : 'personal'
})
const drive = computed(() => (loc.value ? drives.byId(loc.value.acct, loc.value.drive) : undefined))

/** Dot-folders, and a chosen Photos folder when its mapping says to hide it from the plain file views. */
const hidden = (e: Entry) => {
  if (isHidden(e)) return true
  const m = photos.mappingOf(e.acct, e.drive)
  return !!(m && m.hideInFiles && e.isDir && e.path === m.folder)
}
const hiddenCount = computed(() => entries.value.filter(hidden).length)
const shown = computed(() => (showHidden.value ? entries.value : entries.value.filter((e) => !hidden(e))))
const selection = useSelection(() => shown.value)

async function load() {
  const mine = ++seq
  loading.value = true
  errors.value = []
  selection.clear()
  try {
    if (loc.value) {
      const { acct, drive: dv, path } = loc.value
      const res = await listFolder(acct, dv, path)
      if (mine !== seq) return
      const vendor = drives.byId(acct, dv)?.vendor ?? ''
      entries.value = res.entries.map((e) => ({ ...e, acct, drive: dv, vendor }) as Entry).sort(byName)
    } else {
      const res = await loadCategory(cat.value, drives.drives)
      if (mine !== seq) return
      entries.value = res.entries
      errors.value = res.errors
    }
  } catch (e) {
    if (mine !== seq) return
    entries.value = []
    // A folder that is gone (or not allowed): go up to the drive's top, then to the category, saying why.
    errors.value = [(e as Error).message]
    if (loc.value && loc.value.path !== '/') router.replace({ path: '/drive/f', query: { ...route.query, path: '/' } })
    else if (loc.value) router.replace(`/drive/${cat.value}`)
  } finally {
    if (mine === seq) loading.value = false
  }
}

function open(e: Entry) {
  if (e.isDir) router.push({ path: '/drive/f', query: { acct: e.acct, drive: e.drive, path: e.path } })
  else if (editor.status.configured && !e.isSpace && opensInEditorOnClick(e.name)) editor.open(e)
  else showPreview(e)
}

// ---- adding things ----
const isRO = (e: Pick<Entry, 'acct' | 'drive'>) => !!drives.byId(e.acct, e.drive)?.readOnly
const writablePersonal = computed(() => drivesOf(drives.drives, 'personal').filter((d) => !d.readOnly))
/** Can files be added here? Inside a folder: unless the space is read-only. At the top of Personal: if some personal drive is writable. */
const canAdd = computed(() => (loc.value ? !drive.value?.readOnly : cat.value === 'personal' && writablePersonal.value.length > 0))
const addHint = computed(() => {
  if (loc.value) return drive.value?.readOnly ? 'This space is read-only' : ''
  if (cat.value === 'teams') return 'Open a team space to add files'
  if (cat.value === 'shared') return 'Shared items are read-only here'
  return ''
})
let lastTarget: { acct: string; drive: string } | undefined

/** Where a new file or folder goes: inside the open folder, or (at the top of Personal) the drive you pick. */
async function pickTarget(title: string): Promise<Target | null> {
  if (loc.value) return { acct: loc.value.acct, drive: loc.value.drive, dir: loc.value.path }
  const ds = writablePersonal.value
  if (!ds.length) return null
  const d = ds.length === 1 ? ds[0]! : await chooseDrive({ title, drives: ds, preferred: lastTarget })
  if (!d) return null
  lastTarget = { acct: d.acct, drive: d.id }
  return { acct: d.acct, drive: d.id, dir: '/' }
}

const actions = useFileActions({ reload: load, selection })
const { rename, moveCopy, remove } = actions
const newFolder = async () => actions.newFolder(await pickTarget('Create the folder on'))
const upload = async (list: File[]) => {
  if (!canAdd.value || !list.length) return
  actions.upload(list, await pickTarget('Upload to'))
}
const fileInput = ref<HTMLInputElement>()
const onPicked = () => {
  const f = [...(fileInput.value?.files ?? [])]
  if (fileInput.value) fileInput.value.value = ''
  upload(f)
}

// drag files in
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

const selectedReadOnly = computed(() => selection.items.value.some((e) => isRO(e)))

// reload when the place changes, or when the drives become known (the first load can come before them)
watch(() => [route.fullPath, drives.drives.length, editor.saved], load)
onMounted(load)
const onKey = (ev: KeyboardEvent) => {
  if (ev.key === 'Escape' && selection.count.value) selection.clear()
}
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<template>
  <section class="relative min-h-[60vh]" @dragenter="onDragEnter" @dragover="(ev) => hasFiles(ev) && ev.preventDefault()" @dragleave="onDragLeave" @drop="onDrop">
    <div v-if="dropping" class="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl border-2 border-dashed border-accent bg-[var(--scrim)] text-lg font-semibold text-white">Drop files to upload</div>
    <input ref="fileInput" type="file" multiple hidden @change="onPicked" />
    <Breadcrumbs :category="cat" :drive="drive ? { acct: drive.acct, id: drive.id, name: drive.name } : null" :path="loc?.path" />
    <SelectionBar v-if="selection.count.value" :count="selection.count.value" :read-only="selectedReadOnly" :zip-href="zipUrl(selection.items.value)" @move="moveCopy('move', selection.items.value)" @copy="moveCopy('copy', selection.items.value)" @remove="remove(selection.items.value)" @clear="selection.clear()" />
    <div v-else class="mb-3 flex items-center gap-3 text-[13px] text-muted">
      <NewMenu :disabled="!canAdd" @folder="newFolder" @upload="fileInput?.click()" />
      <span v-if="addHint">{{ addHint }}</span>
      <span v-if="hiddenCount">
        {{ hiddenCount }} hidden
        <button type="button" class="cursor-pointer border-0 bg-transparent p-0 text-accent underline" @click="showHidden = !showHidden">{{ showHidden ? 'Hide again' : 'Show' }}</button>
      </span>
      <span class="flex-1" />
      <button type="button" class="iconbtn" aria-label="Refresh" title="Refresh" @click="load"><Icon name="refresh" /></button>
    </div>
    <p v-for="m in errors" :key="m" role="alert" class="mb-2 rounded-md border border-danger px-3 py-2 text-danger">{{ m }}</p>
    <p v-if="loading" class="py-10 text-center text-muted">Loading…</p>
    <p v-else-if="!shown.length" class="py-10 text-center text-muted">
      {{ drives.inCategory(cat).length === 0 && !loc ? 'Nothing here yet: none of your connected accounts has this kind of space.' : 'This folder is empty.' }}
    </p>
    <FileTable v-else :entries="shown" :selection="selection" :read-only="isRO" @open="open" @edit="(e) => editor.open(e)" @rename="rename" @move="(e) => moveCopy('move', [e])" @copy="(e) => moveCopy('copy', [e])" @remove="(e) => remove([e])" />
  </section>
</template>
