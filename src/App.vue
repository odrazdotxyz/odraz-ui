<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { onAuthLost } from '@/api/client'
import { applyConfig, defaultConfig, loadConfig, type AppConfig } from '@/lib/config'
import LoginView from '@/shell/LoginView.vue'
import Toasts from '@/shell/Toasts.vue'
import ShellLayout from '@/shell/ShellLayout.vue'
import { useDrives } from '@/stores/drives'
import { useEditor } from '@/stores/editor'
import { usePhotos } from '@/stores/photos'
import { useSession } from '@/stores/session'

const session = useSession()
const drives = useDrives()
const photos = usePhotos()
const editor = useEditor()
const config = ref<AppConfig>(defaultConfig)

onAuthLost(() => {
  session.markSignedOut()
  drives.clear()
  photos.clear()
})

onMounted(async () => {
  config.value = await loadConfig()
  applyConfig(config.value)
  try {
    await session.refresh()
    if (session.authenticated) await Promise.all([drives.refresh(), photos.refresh(), editor.refresh()])
  } catch {
    session.loaded = true // the gateway is unreachable: show the sign-in, whose calls will say so
  }
})
// signing in (or connecting a second server) makes the drives known
watch(
  () => session.connected.length,
  async (n) => {
    if (n > 0) await Promise.all([drives.refresh(), photos.refresh(), editor.refresh()]).catch(() => {})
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
