<script setup lang="ts">
import { useUploads } from '@/stores/uploads'
const uploads = useUploads()
</script>

<template>
  <div v-if="uploads.items.length" class="card fixed bottom-4 right-4 z-40 grid w-72 gap-2 p-3 shadow-lg" aria-label="Uploads">
    <div v-for="u in uploads.items" :key="u.id">
      <div class="flex justify-between gap-2 text-[13px]"><span class="truncate">{{ u.name }}</span><span class="text-muted">{{ Math.round(u.fraction * 100) }}%</span></div>
      <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" :aria-label="`Uploading ${u.name}`" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(u.fraction * 100)">
        <div class="h-full rounded-full bg-accent transition-[width]" :style="{ width: u.fraction * 100 + '%' }" />
      </div>
    </div>
  </div>
</template>
