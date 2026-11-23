<script setup lang="ts">
import { computed } from 'vue'
import { crumbsOf } from '@/lib/format'
import { CATEGORIES, type Category } from '@/lib/groups'

// Category > (drive, when it is not obvious) > folders. Every part but the last is a link.
const props = defineProps<{ category?: Category; rootLabel?: string; rootTo?: string; folderPath?: string; drive?: { acct: string; id: string; name: string } | null; path?: string }>()
const label = computed(() => props.rootLabel ?? CATEGORIES.find((c) => c.id === props.category)?.label ?? '')
const rootTo = computed(() => props.rootTo ?? `/drive/${props.category}`)
const folder = (path: string) => ({ path: props.folderPath ?? '/drive/f', query: { acct: props.drive!.acct, drive: props.drive!.id, path } })
const parts = computed(() => crumbsOf(props.path ?? '/'))
</script>

<template>
  <nav aria-label="Location" class="mb-3 flex flex-wrap items-center gap-1 text-[15px]">
    <RouterLink v-if="drive" :to="rootTo" class="text-muted no-underline hover:text-ink">{{ label }}</RouterLink>
    <h1 v-else class="m-0 text-[15px] font-semibold">{{ label }}</h1>
    <template v-if="drive">
      <span class="text-muted" aria-hidden="true">/</span>
      <RouterLink v-if="parts.length" :to="folder('/')" class="text-muted no-underline hover:text-ink">{{ drive.name }}</RouterLink>
      <h1 v-else class="m-0 text-[15px] font-semibold">{{ drive.name }}</h1>
      <template v-for="(p, i) in parts" :key="p.path">
        <span class="text-muted" aria-hidden="true">/</span>
        <h1 v-if="i === parts.length - 1" class="m-0 text-[15px] font-semibold">{{ p.name }}</h1>
        <RouterLink v-else :to="folder(p.path)" class="text-muted no-underline hover:text-ink">{{ p.name }}</RouterLink>
      </template>
    </template>
  </nav>
</template>
