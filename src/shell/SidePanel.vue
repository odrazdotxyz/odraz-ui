<script setup lang="ts">
import { watch } from 'vue'
import { useRoute } from 'vue-router'
import { apps } from '@/apps'
import type { NavItem } from '@/apps/registry'
import { useUi } from '@/stores/ui'
import Icon from './Icon.vue'
import UsageBlock from './UsageBlock.vue'

// Built only from what the registered apps declare: groups (a drop-down of items) and plain items.
const ui = useUi()
const route = useRoute()
const entries = apps.flatMap((a) => a.nav)
watch(() => route.fullPath, () => ui.setDrawer(false)) // choosing somewhere closes the drawer
const current = (it: Pick<NavItem, 'to' | 'match'>): boolean => (it.match ? it.match(route.path, route.query) : route.path === it.to.split('?')[0])
</script>

<template>
  <aside id="side-panel" class="flex w-[232px] shrink-0 flex-col gap-2 overflow-y-auto border-r border-line bg-page p-3" :class="ui.drawer ? 'max-md:fixed max-md:bottom-0 max-md:left-0 max-md:top-14 max-md:z-40 max-md:w-72 max-md:shadow-xl' : 'max-md:hidden'">
    <nav class="grid gap-1" aria-label="Library">
      <template v-for="e in entries" :key="e.id">
        <div v-if="e.kind === 'group'">
          <button type="button" class="flex w-full items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-2 text-left font-semibold hover:bg-hover" :aria-expanded="!!ui.navOpen[e.id]" @click="ui.toggleNav(e.id)">
            <Icon :name="e.icon" :size="18" />
            <span class="flex-1">{{ e.label }}</span>
            <Icon name="chevronDown" :size="16" :class="ui.navOpen[e.id] ? '' : '-rotate-90'" class="text-muted transition-transform" />
          </button>
          <div v-if="ui.navOpen[e.id]" class="ml-[19px] mt-0.5 grid gap-0.5 border-l border-line pl-2">
            <RouterLink v-for="it in e.items" :key="it.to" :to="it.to" class="block rounded-md px-2.5 py-1.5 text-ink no-underline hover:bg-hover" :class="{ 'bg-selected': current(it) }" :aria-current="current(it) ? 'page' : undefined">
              <span class="block">{{ it.label }}</span>
              <small v-if="it.sub" class="block text-xs text-muted">{{ it.sub() }}</small>
            </RouterLink>
          </div>
        </div>
        <RouterLink v-else :to="e.to" class="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-ink no-underline hover:bg-hover" :class="[e.indent ? 'ml-6' : 'font-semibold', { 'bg-selected': current(e) }]" :aria-current="current(e) ? 'page' : undefined">
          <Icon :name="e.icon" :size="18" /> {{ e.label }}
        </RouterLink>
      </template>
    </nav>
    <UsageBlock />
  </aside>
</template>
