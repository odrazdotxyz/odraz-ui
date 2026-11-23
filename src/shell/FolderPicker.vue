<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { baseOf, crumbsOf, joinPath } from '@/lib/format'
import { vendorName, type Drive } from '@/lib/groups'
import { listFolder } from '@/apps/drive/browse'
import { badName, createFolder } from '@/apps/drive/ops'
import { useToasts } from '@/stores/toasts'
import Icon from './Icon.vue'
import VendorBadge from './VendorBadge.vue'

// Browse a drive's folders and pick one, creating one on the way if needed. Used as the destination chooser for
// Move and Copy (and, later, to choose the Photos folder).
const props = defineProps<{ drives: Drive[]; start?: { acct: string; drive: string }; startDir?: string; ok: (dir: string, drive: Drive) => string; allowRoot?: boolean; hideOption?: boolean }>()
const emit = defineEmits<{ pick: [{ drive: Drive; folder: string; hide: boolean }]; cancel: [] }>()
const hide = ref(true)
const toasts = useToasts()

const idx = ref(Math.max(0, props.drives.findIndex((d) => props.start && d.acct === props.start.acct && d.id === props.start.drive)))
const drive = computed(() => props.drives[idx.value]!)
const dir = ref(props.startDir || '/') // open where you came from, not at the top of the drive
const folders = ref<string[]>([])
const loading = ref(true)
const error = ref('')
const newName = ref('')
const crumbs = computed(() => crumbsOf(dir.value))
const canUse = computed(() => dir.value !== '/' || props.allowRoot)

async function show() {
  loading.value = true
  error.value = ''
  try {
    const r = await listFolder(drive.value.acct, drive.value.id, dir.value)
    folders.value = r.entries.filter((e) => e.isDir && !e.name.startsWith('.')).map((e) => e.path)
  } catch (e) {
    folders.value = []
    error.value = (e as Error).message
  } finally {
    loading.value = false
  }
}
async function create() {
  const bad = badName(newName.value)
  if (bad) return toasts.show(bad, true)
  try {
    await createFolder({ acct: drive.value.acct, drive: drive.value.id, dir: dir.value }, newName.value)
    dir.value = joinPath(dir.value, newName.value.trim())
    newName.value = ''
  } catch (e) {
    toasts.fail(e)
  }
}
watch([idx, dir], show)
onMounted(show)
</script>

<template>
  <form class="grid gap-3" @submit.prevent="canUse && emit('pick', { drive, folder: dir, hide })">
    <label v-if="drives.length > 1" class="grid gap-1">
      <span class="text-[13px] text-muted">Server</span>
      <select v-model.number="idx" class="field" aria-label="Server" @change="dir = '/'">
        <option v-for="(d, i) in drives" :key="d.acct + d.id" :value="i">{{ vendorName(d.vendor) }} · {{ d.name }}</option>
      </select>
    </label>
    <nav aria-label="Destination" class="flex flex-wrap items-center gap-1 text-[13px]">
      <VendorBadge :vendor="drive.vendor" :size="16" />
      <button type="button" class="border-0 bg-transparent p-0 text-accent underline" @click="dir = '/'">{{ drive.name }}</button>
      <template v-for="c in crumbs" :key="c.path">
        <Icon name="chevron" :size="14" class="text-muted" />
        <button type="button" class="border-0 bg-transparent p-0 text-accent underline" @click="dir = c.path">{{ c.name }}</button>
      </template>
    </nav>
    <div class="max-h-60 min-h-24 overflow-y-auto rounded-md border border-line">
      <p v-if="loading" class="p-3 text-center text-muted">Loading…</p>
      <p v-else-if="error" class="p-3 text-danger" role="alert">{{ error }}</p>
      <p v-else-if="!folders.length" class="p-3 text-center text-muted">No folders here.</p>
      <ul v-else class="m-0 list-none p-0" aria-label="Folders">
        <li v-for="p in folders" :key="p" class="border-b border-line last:border-b-0">
          <button type="button" class="flex w-full items-center gap-2 border-0 bg-transparent px-3 py-2 text-left hover:bg-hover" @click="dir = p">
            <Icon name="folder" /> <span class="flex-1 truncate">{{ baseOf(p) }}</span> <Icon name="chevron" :size="14" class="text-muted" />
          </button>
        </li>
      </ul>
    </div>
    <div class="flex gap-2">
      <input v-model="newName" type="text" class="field" placeholder="New folder name" aria-label="New folder name" @keydown.enter.prevent="create" />
      <button type="button" class="btn" @click="create"><Icon name="folderPlus" /> Create</button>
    </div>
    <label v-if="hideOption" class="flex items-center gap-2 text-[13px]"><input v-model="hide" type="checkbox" /> Hide this folder from Personal (it stays reachable with “Show hidden”)</label>
    <div class="flex justify-end gap-2">
      <button type="button" class="btn" @click="emit('cancel')">Cancel</button>
      <button class="btn btn-primary" :disabled="!canUse">{{ ok(dir, drive) }}</button>
    </div>
  </form>
</template>
