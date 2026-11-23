<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fileUrl } from '@/api/urls'
import { fmtDate, fmtSize } from '@/lib/format'
import { vendorName } from '@/lib/groups'
import { readTextHead } from '@/apps/drive/ops'
import type { Entry } from '@/apps/drive/browse'
import Icon from './Icon.vue'

const props = defineProps<{ entry: Entry }>()
const emit = defineEmits<{ close: [] }>()
const type = computed(() => (props.entry.mime ?? '').split(';')[0] ?? '')
const isImg = computed(() => type.value.startsWith('image/'))
const isVid = computed(() => type.value.startsWith('video/') || /\.(mp4|m4v|webm|ogv)$/i.test(props.entry.name))
const isText = computed(() => type.value.startsWith('text/') || type.value === 'application/json' || /\.(md|csv|json|txt|js|css|html)$/i.test(props.entry.name))
const src = computed(() => fileUrl(props.entry, { inline: true }))
const text = ref('')
const state = ref<'loading' | 'ok' | 'none' | 'error'>(isImg.value || isVid.value ? 'ok' : isText.value ? 'loading' : 'none')
const message = ref('')
const LIMIT = 131072

onMounted(async () => {
  if (!isText.value || isImg.value || isVid.value) return
  try {
    text.value = await readTextHead(props.entry, src.value, LIMIT)
    state.value = 'ok'
  } catch (e) {
    message.value = (e as Error).message
    state.value = 'error'
  }
})
</script>

<template>
  <div>
    <div class="grid min-h-40 place-items-center overflow-auto rounded-md bg-page p-2" style="max-height: 70vh">
      <img v-if="isImg" :src="src" :alt="entry.name" class="max-h-[66vh] max-w-full" @error="state = 'error'; message = 'Could not load the image.'" />
      <video v-else-if="isVid" :src="src" controls preload="metadata" :aria-label="entry.name" class="max-h-[66vh] max-w-full" />
      <pre v-else-if="state === 'ok'" class="m-0 w-full whitespace-pre-wrap break-words text-[13px]">{{ text }}{{ entry.size > LIMIT ? '\n\n… (showing the first 128 KB)' : '' }}</pre>
      <p v-else-if="state === 'loading'" class="text-muted">Loading…</p>
      <p v-else-if="state === 'error'" class="text-danger">{{ message }}</p>
      <p v-else class="text-muted">No preview for this type of file.</p>
    </div>
    <p class="mt-2 text-[13px] text-muted">{{ fmtSize(entry.size) }} · {{ type || 'unknown type' }} · {{ fmtDate(entry.modTime) }} · {{ vendorName(entry.vendor) }}</p>
    <div class="mt-3 flex justify-end gap-2">
      <a class="btn" :href="fileUrl(entry)"><Icon name="download" /> Download</a>
      <button type="button" class="btn btn-primary" @click="emit('close')">Close</button>
    </div>
  </div>
</template>
