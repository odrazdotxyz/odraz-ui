<script setup lang="ts">
import { computed } from 'vue'
import { useUi } from '@/stores/ui'
import Icon from './Icon.vue'

const ui = useUi()
const dark = computed(() => ui.theme === 'dark' || (ui.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches))
const toggle = () => ui.setTheme(dark.value ? 'light' : 'dark')
</script>

<template>
  <button class="iconbtn" type="button" :aria-label="dark ? 'Switch to light theme' : 'Switch to dark theme'" :title="dark ? 'Light theme' : 'Dark theme'" @click="toggle">
    <Icon :name="dark ? 'sun' : 'moon'" :size="18" />
  </button>
</template>
