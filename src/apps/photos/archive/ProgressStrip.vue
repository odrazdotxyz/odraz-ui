<script setup lang="ts">
import { ref } from 'vue'
import { useArchiveQueue, type Run, type Verb } from '@/stores/archiveQueue'

const queue = useArchiveQueue()
const open = ref<Record<number, boolean>>({})
const DOING: Record<Verb, string> = { archive: 'Archiving', restore: 'Restoring', delete: 'Deleting', rescan: 'Rebuilding' }
const DID: Record<Verb, string> = { archive: 'Archived', restore: 'Restored', delete: 'Deleted', rescan: 'Rebuilt' }
const STEP: Record<string, string> = { preparing: 'preparing', uploading: 'uploading', verifying: 'checking', saving: 'saving', removing: 'removing' }
const going = (r: Run) => r.state === 'waiting' || r.state === 'running'
const title = (r: Run) => `${r.state === 'cancelled' ? 'Stopped after' : r.state === 'done' ? DID[r.verb] : DOING[r.verb]} ${r.done} of ${r.total}`
</script>

<template>
  <div v-if="queue.runs.length" role="region" aria-label="Archive progress" class="mb-4 grid gap-2">
    <div v-for="r in queue.runs" :key="r.key" class="card grid gap-1.5 px-3 py-2">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <b>{{ title(r) }}</b>
        <span class="min-w-0 flex-1 truncate text-muted">{{ r.current ? `${r.current.name} · ${STEP[r.current.stage] ?? r.current.stage}` : r.state === 'waiting' ? 'waiting' : '' }}</span>
        <button v-if="going(r)" type="button" class="btn btn-small" @click="queue.cancel(r.key)">Cancel</button>
        <button v-else type="button" class="iconbtn" aria-label="Close" title="Close" @click="queue.dismiss(r.key)">✕</button>
      </div>
      <div v-if="going(r)" class="h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" :aria-label="title(r)" aria-valuemin="0" :aria-valuemax="r.total" :aria-valuenow="r.done">
        <div class="h-full rounded-full bg-accent transition-[width]" :style="{ width: `${(100 * r.done) / Math.max(1, r.total)}%` }" />
      </div>
      <div v-if="r.failed.length || r.notes.length" class="flex flex-wrap items-center gap-x-3">
        <span v-if="r.failed.length" class="text-danger">⚠ {{ r.failed.length }} failed.{{ r.verb === 'archive' && !r.failed.some((f) => f.unsure) ? ' They are still on your server.' : '' }}</span>
        <span v-else class="text-muted">{{ r.notes.length === 1 ? r.notes[0] : `${r.notes.length} were restored under another name.` }}</span>
        <button v-if="r.failed.length || r.notes.length > 1" type="button" class="btn btn-small" :aria-expanded="!!open[r.key]" @click="open[r.key] = !open[r.key]">{{ open[r.key] ? 'Hide details' : 'Show details' }}</button>
      </div>
      <ul v-if="open[r.key]" class="m-0 max-h-48 overflow-auto pl-5 text-[13px]">
        <li v-for="(f, i) in r.failed" :key="`f${i}`">{{ f.name }}: {{ f.message }}</li>
        <li v-for="(n, i) in r.notes" :key="`n${i}`">{{ n }}</li>
      </ul>
    </div>
  </div>
</template>
