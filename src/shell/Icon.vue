<script setup lang="ts">
import { ICONS, type IconName } from '@/design/icons'
withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 16 })
</script>

<template>
  <!-- the paths are static strings from design/icons.ts, never user input -->
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="shrink-0" v-html="ICONS[name]" />
</template>
