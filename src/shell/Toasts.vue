<script setup lang="ts">
import { useToasts } from '@/stores/toasts'
const toasts = useToasts()
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-4 z-50 grid justify-center gap-2 px-3" role="status" aria-live="polite">
    <div v-for="t in toasts.items" :key="t.id" class="pointer-events-auto max-w-xl rounded-lg px-4 py-2.5 text-white shadow-lg" :class="t.error ? 'bg-[#b3261e]' : 'bg-[#1f2937]'">{{ t.message }}</div>
  </div>
</template>
