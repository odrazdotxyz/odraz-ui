<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { avatarUrl, loginUrl } from '@/api/urls'
import { vendorName } from '@/lib/groups'
import { useArchiveQueue } from '@/stores/archiveQueue'
import { confirmBox } from '@/stores/dialogs'
import { useDrives } from '@/stores/drives'
import { useSession, type Backend } from '@/stores/session'
import Icon from './Icon.vue'
import Modal from './Modal.vue'
import SignInForm from './SignInForm.vue'
import VendorBadge from './VendorBadge.vue'

// One round button per server: the user's own picture from that server (else their first letter), the vendor's
// mark in the corner, and a small menu to connect or disconnect.
const props = defineProps<{ backend: Backend }>()
const session = useSession()
const drives = useDrives()
const queue = useArchiveQueue()
const open = ref(false)
const connecting = ref(false)
const noPicture = ref(false)
const root = ref<HTMLElement>()

const lastOne = computed(() => session.connected.length === 1)
const label = computed(() => `${vendorName(props.backend.vendor)}, ${props.backend.connected ? 'signed in as ' + (props.backend.user ?? '') : 'not connected'}`)
const letter = computed(() => (props.backend.user ?? '?').slice(0, 1).toUpperCase())

const outside = (ev: MouseEvent) => {
  if (open.value && root.value && !root.value.contains(ev.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('click', outside))
onBeforeUnmount(() => document.removeEventListener('click', outside))

async function disconnect() {
  open.value = false
  if (queue.busy) {
    const ok = await confirmBox({ title: 'Stop the work in progress?', message: 'Disconnecting ends archiving, restoring or deleting that has not finished.', ok: 'Disconnect', danger: true })
    if (!ok) return
  }
  // nothing more is sent for this server, from before it is let go
  if (lastOne.value) queue.clear()
  else queue.disconnected(props.backend.id)
  await session.disconnect(props.backend.id)
  drives.clear()
  if (session.authenticated) await drives.refresh()
}
async function demoConnect() {
  open.value = false
  await session.demoSignIn(props.backend.id)
  await drives.refresh()
}
async function connected() {
  connecting.value = false
  await drives.refresh()
}
</script>

<template>
  <span ref="root" class="relative">
    <button
      type="button"
      class="relative grid h-8 w-8 place-items-center rounded-full border-0 bg-transparent p-0"
      :class="backend.connected ? '' : 'opacity-60'"
      :title="`${vendorName(backend.vendor)} · ${backend.connected ? (backend.user ?? 'connected') : 'not connected'}`"
      :aria-label="label"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click.stop="open = !open"
    >
      <img v-if="backend.connected && !noPicture" :src="avatarUrl(backend.id)" alt="" class="h-8 w-8 rounded-full object-cover" @error="noPicture = true" />
      <span v-else-if="backend.connected" class="grid h-8 w-8 place-items-center rounded-full bg-accent text-[13px] font-semibold text-accent-ink">{{ letter }}</span>
      <span v-else class="grid h-8 w-8 place-items-center rounded-full border border-line-strong text-muted"><Icon name="plug" :size="16" /></span>
      <span class="absolute -bottom-0.5 -right-0.5 rounded-full bg-surface p-px"><VendorBadge :vendor="backend.vendor" :size="14" /></span>
    </button>
    <div v-if="open" class="absolute right-0 top-10 z-30 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-lg">
      <div class="flex items-center gap-2 px-2.5 py-2">
        <VendorBadge :vendor="backend.vendor" :size="18" />
        <div class="min-w-0">
          <b class="block">{{ vendorName(backend.vendor) }}</b>
          <small class="block truncate text-muted">{{ backend.connected ? (backend.user ?? 'connected') : 'not connected' }}</small>
        </div>
      </div>
      <div role="menu" :aria-label="`${vendorName(backend.vendor)} account`">
      <button v-if="backend.connected" role="menuitem" class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-hover" @click="disconnect">
        <Icon name="unplug" /> {{ lastOne ? 'Disconnect and sign out' : 'Disconnect' }}
      </button>
      <template v-else>
        <button v-if="backend.demo" role="menuitem" class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-hover" @click="demoConnect"><Icon name="plug" /> Connect</button>
        <template v-else>
          <a v-if="backend.oidc" role="menuitem" :href="loginUrl(backend.id)" class="flex items-center gap-2 rounded-md px-2.5 py-2 text-ink no-underline hover:bg-hover"><Icon name="plug" /> Connect with the login page</a>
          <button role="menuitem" class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-hover" @click="((open = false), (connecting = true))">
            <Icon name="plug" /> Connect with an {{ backend.vendor === 'nextcloud' ? 'app password' : 'app token' }}
          </button>
        </template>
      </template>
      </div>
    </div>
    <Modal v-if="connecting" :title="`Connect ${vendorName(backend.vendor)}`" @close="connecting = false">
      <SignInForm :backends="[backend]" @done="connected" />
      <div class="mt-4 flex justify-end"><button type="button" class="btn" @click="connecting = false">Cancel</button></div>
    </Modal>
  </span>
</template>
