<script setup lang="ts">
import Icon from '@/shell/Icon.vue'
import { useDrives } from '@/stores/drives'

// Replaces the toolbar while something is ticked.
defineProps<{ count: number; readOnly: boolean; zipHref: string }>()
const drives = useDrives()
const emit = defineEmits<{ move: []; copy: []; remove: []; clear: [] }>()
</script>

<template>
  <div class="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-selected px-3 py-2" role="toolbar" aria-label="Selection">
    <b>{{ count }} selected</b>
    <span class="flex-1" />
    <a class="btn" :href="zipHref"><Icon name="download" /> Download .zip</a>
    <slot />
    <button type="button" class="btn" :disabled="readOnly" @click="emit('move')"><Icon name="move" /> Move</button>
    <button type="button" class="btn" :disabled="!drives.canWrite" @click="emit('copy')"><Icon name="copy" /> Copy</button>
    <button type="button" class="btn" :disabled="readOnly" @click="emit('remove')"><Icon name="trash" /> Delete</button>
    <button type="button" class="iconbtn" aria-label="Clear selection" title="Clear selection (Esc)" @click="emit('clear')">✕</button>
  </div>
</template>
