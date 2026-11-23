<script setup lang="ts">
import { computed } from 'vue'
import { fmtPct, fmtSize } from '@/lib/format'
import { vendorName } from '@/lib/groups'
import { useDrives } from '@/stores/drives'
import { useSession } from '@/stores/session'

const session = useSession()
const drives = useDrives()
// One row per connected server: the usage of its personal drive.
const rows = computed(() =>
  session.connected
    .map((b) => ({ b, d: drives.usage(b.id) }))
    .filter((r) => r.d && r.d.used != null)
    .map(({ b, d }) => {
      const pct = d!.total ? Math.min(100, (d!.used! / d!.total) * 100) : null
      return { id: b.id, name: vendorName(b.vendor), used: d!.used!, total: d!.total, pct, level: pct == null ? '' : pct >= 90 ? 'bg-danger' : pct >= 75 ? 'bg-warn' : 'bg-accent' }
    }),
)
</script>

<template>
  <section v-if="rows.length" class="mt-auto border-t border-line px-2 pb-1 pt-3" aria-label="Storage">
    <h2 class="m-0 mb-2 text-[13px] font-normal text-muted">Storage</h2>
    <div v-for="r in rows" :key="r.id" class="mb-3">
      <div class="flex items-baseline justify-between text-[13px]"><span class="font-medium">{{ r.name }}</span><span class="text-muted">{{ r.pct == null ? 'No limit' : fmtPct(r.pct) }}</span></div>
      <div v-if="r.pct != null" class="my-1 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" :aria-label="`${r.name} storage used`" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(r.pct)">
        <div class="h-full min-w-0.5 rounded-full" :class="r.level" :style="{ width: r.pct + '%' }" />
      </div>
      <small class="block text-xs text-muted">{{ r.pct == null ? fmtSize(r.used) + ' used' : `${fmtSize(r.used)} of ${fmtSize(r.total!)}` }}</small>
    </div>
  </section>
</template>
