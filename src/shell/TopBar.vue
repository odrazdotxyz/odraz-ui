<script setup lang="ts">
import type { AppConfig } from '@/lib/config'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import BrandLogo from './BrandLogo.vue'
import AccountButton from './AccountButton.vue'
import Icon from './Icon.vue'
import ThemeSwitch from './ThemeSwitch.vue'

const props = defineProps<{ config: AppConfig }>()
const session = useSession()
const ui = useUi()
</script>

<template>
  <header class="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
    <button type="button" class="iconbtn md:hidden" aria-label="Menu" aria-controls="side-panel" :aria-expanded="ui.drawer" @click="ui.setDrawer(!ui.drawer)"><Icon name="menu" :size="20" /></button>
    <RouterLink to="/" class="flex items-center gap-2 text-ink no-underline">
      <BrandLogo :config="config" class="h-7" />
      <span class="text-[17px] font-semibold" :class="{ 'sr-only': config.logo }">{{ config.name }}</span>
    </RouterLink>
    <div class="flex-1" />
    <AccountButton v-for="b in session.backends" :key="b.id" :backend="b" />
    <ThemeSwitch />
    <RouterLink to="/settings" class="iconbtn" active-class="!bg-selected !text-accent" aria-label="Settings" title="Settings"><Icon name="settings" :size="18" /></RouterLink>
  </header>
</template>
