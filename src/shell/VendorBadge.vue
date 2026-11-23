<script setup lang="ts">
// Small marks drawn for this project (not the vendors' official logos), so an item always shows which server it is on.
withDefaults(defineProps<{ vendor: string; size?: number }>(), { size: 14 })
const MARKS: Record<string, { name: string; bg: string; mark: string }> = {
  opencloud: {
    name: 'OpenCloud',
    bg: '#1d3b53',
    mark: '<circle cx="12" cy="12" r="5.2" fill="none" stroke="#fff" stroke-width="2.6"/><path d="M12 3.5V7" stroke="#1d3b53" stroke-width="3"/><path d="M12 3.5V7" stroke="#6fd0ff" stroke-width="1.6" stroke-linecap="round"/>',
  },
  nextcloud: {
    name: 'Nextcloud',
    bg: '#0082c9',
    mark: '<circle cx="5.2" cy="12" r="2.7" fill="none" stroke="#fff" stroke-width="1.7"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="18.8" cy="12" r="2.7" fill="none" stroke="#fff" stroke-width="1.7"/>',
  },
}
</script>

<template>
  <svg v-if="MARKS[vendor]" :width="size" :height="size" viewBox="0 0 24 24" role="img" class="shrink-0">
    <title>{{ MARKS[vendor]!.name }}</title>
    <circle cx="12" cy="12" r="12" :fill="MARKS[vendor]!.bg" />
    <g v-html="MARKS[vendor]!.mark" />
  </svg>
  <span v-else class="inline-grid shrink-0 place-items-center rounded-full bg-line-strong text-[9px] font-semibold uppercase text-ink" :style="{ width: size + 'px', height: size + 'px' }" :title="vendor">{{ vendor.slice(0, 1) }}</span>
</template>
