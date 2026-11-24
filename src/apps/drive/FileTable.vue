<script setup lang="ts">
import { fileUrl } from '@/api/urls'
import { fmtDate, fmtSize } from '@/lib/format'
import { iconFor } from '@/lib/icons'
import Icon from '@/shell/Icon.vue'
import VendorBadge from '@/shell/VendorBadge.vue'
import type { Entry } from './browse'
import { editKind } from './editable'
import { useEditor } from '@/stores/editor'
import { useDrives } from '@/stores/drives'
import type { useSelection } from './selection'

const props = defineProps<{ entries: Entry[]; selection: ReturnType<typeof useSelection>; readOnly?: (e: Entry) => boolean }>()
const editor = useEditor()
const drives = useDrives()
const canEdit = (e: Entry) => editor.status.configured && !e.isSpace && editKind(e.name, e.isDir)
const emit = defineEmits<{ edit: [Entry]; open: [Entry]; rename: [Entry]; move: [Entry]; copy: [Entry]; remove: [Entry] }>()
const ro = (e: Entry) => !!props.readOnly?.(e)
</script>

<template>
  <table class="w-full border-collapse text-left">
    <thead>
      <tr class="border-b border-line text-muted">
        <th class="w-9 py-2 pl-1 font-normal">
          <input type="checkbox" aria-label="Select all" :checked="selection.count.value > 0 && selection.count.value === entries.filter((e) => !e.isSpace).length" @change="($event.target as HTMLInputElement).checked ? selection.selectAll() : selection.clear()" />
        </th>
        <th class="py-2 font-normal">Name</th>
        <th class="w-28 py-2 text-right font-normal max-sm:hidden">Size</th>
        <th class="w-48 py-2 pl-6 font-normal max-md:hidden">Modified</th>
        <th class="w-44 py-2"><span class="sr-only">Actions</span></th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="e in entries" :key="`${e.acct}|${e.drive}|${e.path}`" class="border-b border-line" :class="selection.isSelected(e) ? 'bg-selected' : 'hover:bg-hover'">
        <td class="py-1.5 pl-1">
          <input v-if="!e.isSpace" type="checkbox" :aria-label="`Select ${e.name}`" :checked="selection.isSelected(e)" @click.stop="selection.toggle(e, ($event as MouseEvent).shiftKey)" />
        </td>
        <td class="py-1.5">
          <button type="button" class="flex min-w-0 items-center gap-2.5 border-0 bg-transparent p-0 text-left text-ink" @click="emit('open', e)">
            <span class="relative inline-flex text-muted">
              <Icon :name="iconFor(e)" :size="18" />
              <span class="absolute -bottom-1 -right-1.5 rounded-full bg-surface p-px"><VendorBadge :vendor="e.vendor" :size="12" /></span>
            </span>
            <span class="truncate">{{ e.name }}</span>
          </button>
        </td>
        <td class="py-1.5 text-right text-muted tabular-nums max-sm:hidden">{{ e.isSpace ? (e.used != null ? fmtSize(e.used) : '') : e.isDir ? '' : fmtSize(e.size) }}</td>
        <td class="whitespace-nowrap py-1.5 pl-6 text-muted max-md:hidden">{{ fmtDate(e.modTime) }}</td>
        <td class="whitespace-nowrap py-1.5 text-right">
          <template v-if="!e.isSpace">
            <a v-if="!e.isDir" class="iconbtn" :href="fileUrl(e)" :aria-label="`Download ${e.name}`" title="Download"><Icon name="download" /></a>
            <button v-if="canEdit(e)" type="button" class="iconbtn" :aria-label="`${canEdit(e) === 'edit' && !ro(e) ? 'Edit' : 'Open in editor'} ${e.name}`" :title="canEdit(e) === 'edit' && !ro(e) ? 'Edit' : 'Open in editor'" @click="emit('edit', e)"><Icon name="fileEdit" /></button>
            <button type="button" class="iconbtn" :aria-label="`Rename ${e.name}`" title="Rename" :disabled="ro(e)" @click="emit('rename', e)"><Icon name="pencil" /></button>
            <button type="button" class="iconbtn" :aria-label="`Move ${e.name}`" title="Move" :disabled="ro(e)" @click="emit('move', e)"><Icon name="move" /></button>
            <button type="button" class="iconbtn" :aria-label="`Copy ${e.name}`" title="Copy" :disabled="!drives.canWrite" @click="emit('copy', e)"><Icon name="copy" /></button>
            <button type="button" class="iconbtn" :aria-label="`Delete ${e.name}`" title="Delete" :disabled="ro(e)" @click="emit('remove', e)"><Icon name="trash" /></button>
          </template>
        </td>
      </tr>
    </tbody>
  </table>
</template>
