<script setup lang="ts">
import { computed, ref } from 'vue'
import { ApiError } from '@/api/client'
import { vendorName } from '@/lib/groups'
import { useSession, type Backend } from '@/stores/session'

// Signs in to a server with a user name and an app token (OpenCloud) or app password (Nextcloud). The gateway never
// needs the account's main password.
const props = defineProps<{ backends: Backend[] }>()
const emit = defineEmits<{ done: [] }>()
const session = useSession()

const chosen = ref(props.backends[0]?.id ?? '')
const user = ref('')
const secret = ref('')
const busy = ref(false)
const error = ref('')

const backend = computed(() => props.backends.find((b) => b.id === chosen.value) ?? props.backends[0])
const secretLabel = computed(() => (backend.value?.vendor === 'nextcloud' ? 'App password' : 'App token'))
const label = (b: Backend) => vendorName(b.vendor) + (props.backends.filter((x) => x.vendor === b.vendor).length > 1 ? ` · ${b.id}` : '')

async function submit() {
  if (!backend.value) return
  busy.value = true
  error.value = ''
  try {
    await session.signIn(backend.value.id, user.value.trim(), secret.value)
    secret.value = ''
    emit('done')
  } catch (e) {
    error.value = e instanceof ApiError && e.status === 401 ? `The server did not accept that user name and ${secretLabel.value.toLowerCase()}.` : (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form class="grid gap-3" @submit.prevent="submit">
    <label v-if="backends.length > 1" class="grid gap-1">
      <span class="sr-only">Server</span>
      <select v-model="chosen" class="field" aria-label="Server">
        <option v-for="b in backends" :key="b.id" :value="b.id">{{ label(b) }}</option>
      </select>
    </label>
    <input v-model="user" class="field" type="text" placeholder="User name" aria-label="User name" autocomplete="username" required />
    <input v-model="secret" class="field" type="password" :placeholder="secretLabel" :aria-label="secretLabel" autocomplete="current-password" required />
    <button class="btn btn-primary" :disabled="busy">Sign in</button>
    <p v-if="error" role="alert" class="m-0 text-[13px] text-danger">{{ error }}</p>
  </form>
</template>
