<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { apps } from '@/apps'

// Where you set things up rather than use them. Every app contributes its own cards; the shell only lists them.
const sections = apps.flatMap((a) => (a.settings ?? []).map((s) => ({ key: `${a.id}/${s.id}`, component: defineAsyncComponent(s.component) })))
</script>

<template>
  <div class="mx-auto grid max-w-2xl gap-4">
    <h1 class="m-0 text-[22px] font-semibold">Settings</h1>
    <component :is="s.component" v-for="s in sections" :key="s.key" />
    <p class="m-0 text-[13px] text-muted">Servers are connected and disconnected from the round buttons in the top bar.</p>
  </div>
</template>
