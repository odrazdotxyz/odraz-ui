<script setup lang="ts">
import type { AppConfig } from '@/lib/config'
import EditorHost from './EditorHost.vue'
import DialogHost from './DialogHost.vue'
import SidePanel from './SidePanel.vue'
import { useUi } from '@/stores/ui'
import Toasts from './Toasts.vue'
import TopBar from './TopBar.vue'
import UploadPanel from './UploadPanel.vue'

defineProps<{ config: AppConfig }>()
const ui = useUi()
</script>

<template>
  <div class="flex h-full flex-col">
    <TopBar :config="config" />
    <div class="relative flex min-h-0 flex-1">
      <div v-if="ui.drawer" class="fixed inset-0 top-14 z-30 bg-[var(--scrim)] md:hidden" aria-hidden="true" @click="ui.setDrawer(false)" />
      <SidePanel />
      <main class="min-w-0 flex-1 overflow-y-auto p-5 max-sm:p-3"><RouterView /></main>
    </div>
    <DialogHost />
    <EditorHost />
    <UploadPanel />
    <Toasts />
  </div>
</template>
