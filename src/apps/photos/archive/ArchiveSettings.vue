<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { storageName } from '@/lib/archive'
import { vendorName } from '@/lib/groups'
import { forgetTargets, refsFor, savedTarget } from '@/lib/remember'
import { storageOf, useArchive } from '@/stores/archive'
import { useArchiveQueue } from '@/stores/archiveQueue'
import { confirmBox } from '@/stores/dialogs'
import { useDrives } from '@/stores/drives'
import { useSession } from '@/stores/session'
import { useToasts } from '@/stores/toasts'
import ConnectDialog from './ConnectDialog.vue'
import ConnectForm from './ConnectForm.vue'

type Rebuilt = { rebuilt?: number; orphans?: { key: string; reason: string }[]; problems?: { path: string; error: string }[] }

const archive = useArchive()
const queue = useArchiveQueue()
const drives = useDrives()
const toasts = useToasts()
const session = useSession()
const refs = computed(() => refsFor(drives.drives, session.backends))
// browser storage tells nobody when it changes: looked at again when the drives or the connection do
const saved = ref(false)
const look = () => (saved.value = savedTarget(refs.value) !== null)
watch(() => [refs.value, archive.target], look, { immediate: true })
function forget() {
  forgetTargets(refs.value)
  look()
}
const status = ref('')
const left = ref<string[]>([])
const own = computed(() => drives.drives.filter((d) => d.kind === 'personal' && !d.readOnly))
const storage = computed(() => (archive.target?.configured ? storageOf(archive.target) : null))

onMounted(() => archive.refresh().catch((e) => toasts.fail(e)))

async function guard(fn: () => Promise<void>) {
  status.value = ''
  left.value = []
  try {
    await fn()
  } catch (e) {
    toasts.fail(e)
  }
}
const check = () =>
  guard(async () => {
    await archive.check()
    status.value = 'It works.'
  })
const remove = () =>
  guard(async () => {
    const ok = await confirmBox({ title: 'Remove the storage?', message: 'Your keys are forgotten, here and in this browser. Nothing in the storage is deleted.', ok: 'Remove', danger: true })
    if (ok) await archive.remove(refs.value)
  })
const rebuild = () =>
  guard(async () => {
    if (!own.value.length || !(await archive.ensureConnected('Needed to rebuild the archive list.', undefined, 'Connect & rebuild'))) return
    status.value = 'Rebuilding…'
    const key = queue.start('rescan', own.value.map((d) => ({ acct: d.acct, drive: d.id, name: vendorName(d.vendor) })))
    const run = await queue.finished(key)
    if (run.state === 'cancelled') {
      status.value = 'The rebuild was stopped.'
      return
    }
    const results = run.results as Rebuilt[]
    const n = results.reduce((sum, r) => sum + (r.rebuilt ?? 0), 0)
    status.value = `${n} ${n === 1 ? 'item' : 'items'} rebuilt.`
    left.value = [
      ...run.failed.map((f) => `${f.name}: ${f.message}`),
      ...results.flatMap((r) => [...(r.orphans ?? []).map((o) => `${o.key}: ${o.reason}`), ...(r.problems ?? []).map((p) => `${p.path}: ${p.error}`)]),
    ]
    if (!run.failed.length) queue.dismiss(key) // said here
  })
</script>

<template>
  <section class="card p-5" aria-labelledby="archive-h">
    <ConnectDialog />
    <h2 id="archive-h" class="m-0 mb-1 text-base font-semibold">Archive storage</h2>
    <p class="m-0 mb-3 text-muted">Archived pictures and videos are kept in your own S3 storage. Your keys last as long as you stay signed in.</p>
    <!-- the drives name what is remembered and forgotten: nothing is offered before they are known -->
    <p v-if="!drives.loaded" class="m-0 text-muted">Loading…</p>
    <p v-else-if="!drives.canWrite" class="m-0 text-muted">This gateway is read-only: the archive can be looked at, not changed.</p>
    <template v-else-if="storage">
      <dl class="m-0 mb-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt class="text-muted">Endpoint</dt>
        <dd class="m-0 break-all">{{ storage.endpoint || 'AWS' }}</dd>
        <dt class="text-muted">Storage</dt>
        <dd class="m-0 break-all">{{ storageName(storage) }}</dd>
        <template v-if="archive.target?.region"><dt class="text-muted">Region</dt><dd class="m-0">{{ archive.target.region }}</dd></template>
      </dl>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn" @click="check">Check</button>
        <button type="button" class="btn" :disabled="queue.busy" @click="remove">Remove</button>
        <button type="button" class="btn" :disabled="queue.busy" @click="rebuild">Rebuild archive list from storage</button>
      </div>
      <p v-if="queue.busy" class="mb-0 mt-2 text-[13px] text-muted">Wait for the current work to finish, or cancel it.</p>
    </template>
    <template v-else-if="archive.loaded">
      <div v-if="saved" class="mb-3 flex flex-wrap items-center gap-3">
        <span class="text-muted">A storage is saved on this browser.</span>
        <button type="button" class="btn btn-small" @click="forget">Forget the saved storage</button>
      </div>
      <ConnectForm v-if="!archive.prompt" :prefill="archive.prefill()" submit-label="Connect" :cancellable="false" />
    </template>
    <p v-else class="m-0 text-muted">Loading…</p>
    <p v-if="status" role="status" class="mb-0 mt-3">{{ status }}</p>
    <ul v-if="left.length" class="mb-0 mt-1 max-h-48 overflow-auto pl-5 text-[13px] text-muted">
      <li v-for="(l, i) in left" :key="i" class="break-all">{{ l }}</li>
    </ul>
  </section>
</template>
