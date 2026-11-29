<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { onAuthLost } from '@/api/client'
import { applyConfig, defaultConfig, loadConfig, type AppConfig } from '@/lib/config'
import LoginView from '@/shell/LoginView.vue'
import Toasts from '@/shell/Toasts.vue'
import ShellLayout from '@/shell/ShellLayout.vue'
import { useArchive } from '@/stores/archive'
import { useArchiveQueue } from '@/stores/archiveQueue'
import { useDrives } from '@/stores/drives'
import { useEditor } from '@/stores/editor'
import { usePhotos } from '@/stores/photos'
import { useSession } from '@/stores/session'
import { useToasts } from '@/stores/toasts'

const session = useSession()
const drives = useDrives()
const photos = usePhotos()
const editor = useEditor()
const archive = useArchive()
const queue = useArchiveQueue()
const toasts = useToasts()
const config = ref<AppConfig>(defaultConfig)

onAuthLost(() => {
  session.markSignedOut()
  drives.clear()
  photos.clear()
  archive.clear()
  queue.clear()
})
// signing out on this page ends what was loaded for it, too
watch(
  () => session.authenticated,
  (yes) => {
    if (yes) return
    archive.clear()
    queue.clear()
  },
)
// closing or reloading the page loses what has not been sent to the gateway yet
window.addEventListener('beforeunload', (ev) => {
  if (!queue.unsent) return
  ev.preventDefault()
  ev.returnValue = ''
})

/** What a signed-in page needs; then the storage remembered on this browser is connected again. */
async function loadSignedIn() {
  await Promise.all([drives.refresh(), photos.refresh(), editor.refresh()])
  if (!drives.canWrite) return
  queue.adopt().catch(() => {}) // jobs that are still running at the gateway
  const own = drives.drives.filter((d) => d.kind === 'personal' && !d.readOnly).map((d) => ({ acct: d.acct, drive: d.id }))
  archive.autoConnect(own).catch((e: Error) => toasts.show(`Your saved storage could not be connected: ${e.message}`, true))
}

onMounted(async () => {
  config.value = await loadConfig()
  applyConfig(config.value)
  try {
    await session.refresh()
    if (session.authenticated) await loadSignedIn()
  } catch {
    session.loaded = true // the gateway is unreachable: show the sign-in, whose calls will say so
  }
})
// signing in (or connecting a second server) makes the drives known
watch(
  () => session.connected.length,
  async (n) => {
    if (n > 0) await loadSignedIn().catch(() => {})
  },
)
</script>

<template>
  <div v-if="!session.loaded" class="grid h-full place-items-center text-muted" role="status">Loading…</div>
  <ShellLayout v-else-if="session.authenticated" :config="config" />
  <template v-else>
    <LoginView :config="config" />
    <Toasts />
  </template>
</template>
