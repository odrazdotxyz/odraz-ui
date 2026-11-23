<script setup lang="ts">
import { computed } from 'vue'
import type { AppConfig } from '@/lib/config'
import { useUi } from '@/stores/ui'

// The logo from the config, the dark-ground variant when the theme is dark. Nothing is shown without a configured logo.
const props = defineProps<{ config: AppConfig }>()
const ui = useUi()
const src = computed(() => (ui.isDark && props.config.logoDark ? props.config.logoDark : props.config.logo))
</script>

<template>
  <img v-if="src" :src="src" alt="" />
</template>
