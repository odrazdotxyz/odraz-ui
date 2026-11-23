<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { categoryOfKind, isCategory, type Category } from '@/lib/groups'
import { useDrives } from '@/stores/drives'
import Icon from '@/shell/Icon.vue'
import Breadcrumbs from './Breadcrumbs.vue'
import { isHidden, listFolder, loadCategory, byName, type Entry } from './browse'
import FileTable from './FileTable.vue'
import { useSelection } from './selection'

const route = useRoute()
const router = useRouter()
const drives = useDrives()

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
  // files: preview and the editor arrive with the file operations
}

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
  <section>
    <Breadcrumbs :category="cat" :drive="drive ? { acct: drive.acct, id: drive.id, name: drive.name } : null" :path="loc?.path" />
    <div class="mb-3 flex items-center gap-3 text-[13px] text-muted">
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
    <FileTable v-else :entries="shown" :selection="selection" @open="open" />
  </section>
</template>
