<script setup lang="ts">
import { computed, ref } from 'vue'
import { archiveThumbUrl } from '@/api/urls'
import type { ArchivedFolder, ArchivedItem } from '@/lib/archive'
import { baseOf } from '@/lib/format'
import Icon from '@/shell/Icon.vue'
import VendorBadge from '@/shell/VendorBadge.vue'

// An archived picture or video, or a folder of them, as a square tile.
const props = defineProps<{ item?: ArchivedItem; folder?: ArchivedFolder; vendor: string; selected: boolean; selecting: boolean; selectable: boolean }>()
const emit = defineEmits<{ open: []; toggle: [shift: boolean] }>()
const failed = ref(false)
const name = computed(() => props.folder?.name ?? baseOf(props.item!.originalPath))
const label = computed(() => (props.folder ? 'folder' : props.item!.onServer ? 'also on your server' : 'archived'))
// the button's name holds the text the tile shows
const spoken = computed(() => (props.folder ? `${name.value} ${props.folder.count} ${props.folder.count === 1 ? 'item' : 'items'}, folder` : `${name.value}, ${props.item!.kind === 'video' ? 'video ' : ''}${label.value}`))
const click = (ev: MouseEvent) => (props.selecting ? emit('toggle', ev.shiftKey) : emit('open'))
</script>

<template>
  <div role="listitem" class="relative aspect-square overflow-hidden rounded-lg border border-line bg-surface" :class="selected ? 'outline outline-2 outline-accent' : ''">
    <button type="button" class="block h-full w-full border-0 bg-transparent p-0" :title="name" :aria-label="spoken" @click="click">
      <span v-if="folder" class="grid h-full w-full place-content-center justify-items-center gap-1 text-muted">
        <Icon name="folder" :size="40" />
        <span class="max-w-[90%] truncate text-[13px] text-ink">{{ name }}</span>
        <span class="text-xs">{{ folder.count }} {{ folder.count === 1 ? 'item' : 'items' }}</span>
      </span>
      <template v-else>
        <img v-if="!failed" :src="archiveThumbUrl(item!)" alt="" loading="lazy" class="h-full w-full object-cover" @error="failed = true" />
        <span v-else class="grid h-full w-full place-items-center text-muted"><Icon :name="item!.kind === 'video' ? 'film' : 'image'" :size="32" /></span>
        <span class="absolute inset-x-1.5 bottom-1.5 flex justify-center text-[11px] text-white">
          <span class="truncate rounded bg-black/70 px-1.5 py-0.5">{{ item!.kind === 'video' ? `video · ${label}` : label }}</span>
        </span>
      </template>
    </button>
    <input v-if="selectable" type="checkbox" class="absolute left-2 top-2 h-4 w-4" :checked="selected" :aria-label="folder ? `Select folder ${name}` : `Select ${name}`" @click.stop="emit('toggle', ($event as MouseEvent).shiftKey)" />
    <span class="absolute right-1.5 top-1.5"><VendorBadge :vendor="vendor" :size="16" /></span>
  </div>
</template>
