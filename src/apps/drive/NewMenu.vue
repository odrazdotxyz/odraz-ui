<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from '@/shell/Icon.vue'

// "+ New": one button for what you can add here.
defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ folder: []; upload: [] }>()
const open = ref(false)
const root = ref<HTMLElement>()
const outside = (ev: MouseEvent) => {
  if (open.value && root.value && !root.value.contains(ev.target as Node)) open.value = false
}
const pick = (fn: 'folder' | 'upload') => {
  open.value = false
  if (fn === 'folder') emit('folder')
  else emit('upload')
}
onMounted(() => document.addEventListener('click', outside))
onBeforeUnmount(() => document.removeEventListener('click', outside))
</script>

<template>
  <span ref="root" class="relative">
    <button type="button" class="btn btn-primary" :disabled="disabled" aria-haspopup="menu" :aria-expanded="open" @click="open = !open"><Icon name="plus" /> New <Icon name="chevronDown" :size="14" /></button>
    <div v-if="open" role="menu" class="absolute left-0 top-10 z-20 w-44 rounded-xl border border-line bg-surface p-1.5 shadow-lg">
      <button role="menuitem" class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-hover" @click="pick('folder')"><Icon name="folderPlus" /> New folder</button>
      <button role="menuitem" class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-hover" @click="pick('upload')"><Icon name="upload" /> Upload</button>
    </div>
  </span>
</template>
