<script setup lang="ts">
import type { AppConfig } from '@/lib/config'
import EditorHost from './EditorHost.vue'
import DialogHost from './DialogHost.vue'
import SidePanel from './SidePanel.vue'
import Toasts from './Toasts.vue'
import TopBar from './TopBar.vue'
import UploadPanel from './UploadPanel.vue'

defineProps<{ config: AppConfig }>()
</script>

<template>
  <div class="flex h-full flex-col">
    <TopBar :config="config" />
    <div class="flex min-h-0 flex-1">
      <SidePanel />
      <main class="min-w-0 flex-1 overflow-y-auto p-5 max-sm:p-3"><RouterView /></main>
    </div>
    <DialogHost />
    <EditorHost />
    <UploadPanel />
    <Toasts />
  </div>
</template>
