<script setup lang="ts">
import { computed, ref } from 'vue'
import { fileUrl, thumbUrl } from '@/api/urls'
import Icon from '@/shell/Icon.vue'
import VendorBadge from '@/shell/VendorBadge.vue'
import type { Kind } from '@/lib/kind'
import type { Entry } from '../drive/browse'

// A picture, a video or a folder as a square tile. The thumbnail comes from the server that holds the file; where a
// server has none (videos on OpenCloud), the video's own first frame is shown instead.
const props = defineProps<{ entry: Entry & { kind: Kind }; selected: boolean; selecting: boolean; readOnly: boolean }>()
const emit = defineEmits<{ open: []; toggle: [shift: boolean]; rename: []; move: []; remove: [] }>()
const thumbFailed = ref(false)
const isDir = computed(() => props.entry.kind === 'dir')
const click = (ev: MouseEvent) => (props.selecting ? emit('toggle', ev.shiftKey) : emit('open'))
</script>

<template>
  <div role="listitem" class="group relative aspect-square overflow-hidden rounded-lg border border-line bg-surface" :class="selected ? 'outline outline-2 outline-accent' : ''">
    <button type="button" class="block h-full w-full border-0 bg-transparent p-0 text-left" :title="entry.name" :aria-label="entry.kind === 'video' ? `${entry.name}, video` : entry.name" @click="click">
      <div v-if="isDir" class="grid h-full w-full place-items-center gap-1 text-muted">
        <span class="grid justify-items-center gap-1"><Icon name="folder" :size="40" /><span class="max-w-[90%] truncate text-[13px] text-ink">{{ entry.name }}</span></span>
      </div>
      <template v-else>
        <img v-if="!thumbFailed" :src="thumbUrl(entry, 256)" :alt="entry.name" loading="lazy" class="h-full w-full object-cover" @error="thumbFailed = true" />
        <video v-else-if="entry.kind === 'video'" :src="fileUrl(entry, { inline: true }) + '#t=0.1'" preload="metadata" muted class="h-full w-full object-cover" aria-hidden="true" />
        <div v-else class="grid h-full w-full place-items-center text-muted"><Icon name="image" :size="32" /></div>
        <span v-if="entry.kind === 'video'" aria-hidden="true" class="absolute bottom-1.5 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white">▶ video</span>
      </template>
    </button>
    <input type="checkbox" class="absolute left-2 top-2 h-4 w-4" :class="selected || selecting ? '' : 'opacity-0 focus:opacity-100 group-hover:opacity-100'" :checked="selected" :aria-label="`Select ${entry.name}`" @click.stop="emit('toggle', ($event as MouseEvent).shiftKey)" />
    <span class="absolute right-1.5 top-1.5"><VendorBadge :vendor="entry.vendor" :size="16" /></span>
    <div v-if="!selecting" class="absolute inset-x-0 bottom-0 flex justify-end gap-0.5 bg-gradient-to-t from-black/60 to-transparent p-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
      <a v-if="!isDir" class="iconbtn !text-white hover:!bg-white/20" :href="fileUrl(entry)" :aria-label="`Download ${entry.name}`" title="Download"><Icon name="download" /></a>
      <button type="button" class="iconbtn !text-white hover:!bg-white/20" :disabled="readOnly" :aria-label="`Rename ${entry.name}`" title="Rename" @click="emit('rename')"><Icon name="pencil" /></button>
      <button type="button" class="iconbtn !text-white hover:!bg-white/20" :disabled="readOnly" :aria-label="`Move ${entry.name}`" title="Move" @click="emit('move')"><Icon name="move" /></button>
      <button type="button" class="iconbtn !text-white hover:!bg-white/20" :disabled="readOnly" :aria-label="`Delete ${entry.name}`" title="Delete" @click="emit('remove')"><Icon name="trash" /></button>
    </div>
  </div>
</template>
