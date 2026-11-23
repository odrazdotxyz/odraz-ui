<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { zipUrl } from '@/api/urls'
import { parentOf } from '@/lib/format'
import { categoryOfKind, drivesOf, isCategory, type Category } from '@/lib/groups'
import { useDrives } from '@/stores/drives'
import { chooseDrive, chooseFolder, askText, confirmBox, showPreview } from '@/stores/dialogs'
import { useToasts } from '@/stores/toasts'
import { useUploads } from '@/stores/uploads'
import Icon from '@/shell/Icon.vue'
import Breadcrumbs from './Breadcrumbs.vue'
import { isHidden, listFolder, loadCategory, byName, type Entry } from './browse'
import FileTable from './FileTable.vue'
import NewMenu from './NewMenu.vue'
import SelectionBar from './SelectionBar.vue'
import { createFolder, moveOrCopy, removeEntries, renameEntry, uploadFile, type Target } from './ops'
import { useSelection } from './selection'

const route = useRoute()
const router = useRouter()
const drives = useDrives()
const toasts = useToasts()
const uploads = useUploads()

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

const hiddenCount = computed(() => entries.value.filter(isHidden).length)
const shown = computed(() => (showHidden.value ? entries.value : entries.value.filter((e) => !isHidden(e))))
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

async function newFolder() {
  const t = await pickTarget('Create the folder on')
  if (!t) return
  const name = await askText({ title: 'New folder', label: 'Folder name', ok: 'Create' })
  if (!name) return
  try {
    await createFolder(t, name)
    toasts.show(`Created ${name}`)
    await load()
  } catch (e) {
    toasts.fail(e)
  }
}

async function upload(list: File[]) {
  if (!canAdd.value || !list.length) return
  const t = await pickTarget('Upload to')
  if (!t) return
  let ok = 0
  for (const file of list) {
    const id = uploads.start(file.name)
    const prog = (f: number) => uploads.progress(id, f)
    try {
      try {
        await uploadFile(file, t, false, prog)
      } catch (e) {
        if ((e as { code?: string }).code !== 'exists') throw e
        if (!(await confirmBox({ title: 'Replace file?', message: `“${file.name}” already exists in this folder.`, ok: 'Replace', danger: true }))) continue
        await uploadFile(file, t, true, prog)
      }
      ok++
    } catch (e) {
      toasts.fail(new Error(`${file.name}: ${(e as Error).message}`))
    } finally {
      uploads.finish(id)
    }
  }
  if (ok) toasts.show(`Uploaded ${ok} ${ok === 1 ? 'file' : 'files'}`)
  await Promise.all([load(), drives.refresh().catch(() => {})])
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

// ---- acting on entries (one row, or everything ticked) ----
async function rename(e: Entry) {
  const name = await askText({ title: 'Rename', label: 'New name', value: e.name, ok: 'Rename' })
  if (!name || name === e.name) return
  try {
    await renameEntry(e, name)
    toasts.show(`Renamed to ${name}`)
    await load()
  } catch (x) {
    toasts.fail(x)
  }
}
async function moveCopy(kind: 'move' | 'copy', items: Entry[]) {
  const ds = drives.drives.filter((d) => !d.readOnly)
  const first = items[0]
  if (!first || !ds.length) return
  const verb = kind === 'move' ? 'Move' : 'Copy'
  const dest = await chooseFolder({ title: `${verb} ${items.length === 1 ? '“' + first.name + '”' : items.length + ' items'} to`, drives: ds, start: { acct: first.acct, drive: first.drive }, startDir: first.isSpace ? '/' : parentOf(first.path), allowRoot: true, ok: (dir, d) => `${verb} to ${dir === '/' ? d.name : dir.slice(dir.lastIndexOf('/') + 1)}` })
  if (!dest) return
  const cross = items.some((e) => e.acct !== dest.drive.acct || e.drive !== dest.drive.id)
  if (cross) toasts.show(`${kind === 'move' ? 'Moving' : 'Copying'} between servers goes through the gateway and can take a while…`)
  const r = await moveOrCopy(kind, items, { acct: dest.drive.acct, drive: dest.drive.id, dir: dest.folder })
  if (r.done) toasts.show(`${kind === 'move' ? 'Moved' : 'Copied'} ${r.done} ${r.done === 1 ? 'item' : 'items'}`)
  r.failed.forEach((f) => toasts.show(`${f.name}: ${f.message}`, true))
  selection.clear()
  await Promise.all([load(), drives.refresh().catch(() => {})])
}
async function remove(items: Entry[]) {
  const one = items.length === 1 ? items[0]! : null
  const ok = await confirmBox({
    title: one ? `Delete ${one.isDir ? 'folder' : 'file'}?` : `Delete ${items.length} items?`,
    message: one ? `“${one.name}”${one.isDir ? ' and everything in it' : ''} will be deleted.` : 'They, and everything inside any folders, will be deleted.',
    ok: 'Delete',
    danger: true,
  })
  if (!ok) return
  const r = await removeEntries(items)
  if (r.done) toasts.show(`Deleted ${r.done} ${r.done === 1 ? 'item' : 'items'}`)
  r.failed.forEach((f) => toasts.show(`${f.name}: ${f.message}`, true))
  selection.clear()
  await Promise.all([load(), drives.refresh().catch(() => {})])
}
const selectedReadOnly = computed(() => selection.items.value.some((e) => isRO(e)))

// reload when the place changes, or when the drives become known (the first load can come before them)
watch(() => [route.fullPath, drives.drives.length], load)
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
    <FileTable v-else :entries="shown" :selection="selection" :read-only="isRO" @open="open" @rename="rename" @move="(e) => moveCopy('move', [e])" @copy="(e) => moveCopy('copy', [e])" @remove="(e) => remove([e])" />
  </section>
</template>
