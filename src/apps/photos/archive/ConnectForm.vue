<script setup lang="ts">
import { computed, ref } from 'vue'
import { refsFor, type TargetForm } from '@/lib/remember'
import { useArchive } from '@/stores/archive'
import { useArchiveQueue } from '@/stores/archiveQueue'
import { useDrives } from '@/stores/drives'
import { useSession } from '@/stores/session'

// The storage connection. A real form with the standard field names, so a password manager can fill it.
const props = withDefaults(defineProps<{ prefill: Partial<TargetForm>; submitLabel: string; cancellable?: boolean }>(), { cancellable: true })
const emit = defineEmits<{ done: []; cancel: [] }>()
const archive = useArchive()
const queue = useArchiveQueue()
const drives = useDrives()
const session = useSession()
const refs = computed(() => refsFor(drives.drives, session.backends))

const form = ref<TargetForm>({ endpoint: '', region: '', bucket: '', prefix: '', pathStyle: false, accessKeyId: '', secretAccessKey: '', ...props.prefill })
const remember = ref(false)
const busy = ref(false)
const error = ref('')
// the gateway stops the jobs of the storage that is replaced
const blocked = computed(() => queue.busy && !!archive.target?.configured)

async function submit() {
  if (busy.value || blocked.value || !drives.loaded) return
  busy.value = true
  error.value = ''
  try {
    await archive.connect(form.value, remember.value && refs.value.length > 0, refs.value)
    emit('done')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form class="grid gap-3" @submit.prevent="submit">
    <label class="grid gap-1"><span class="font-medium">Endpoint</span><input v-model="form.endpoint" class="field" name="endpoint" placeholder="s3.example.com" aria-describedby="endpoint-hint" /><small id="endpoint-hint" class="text-muted">Leave empty for Amazon S3.</small></label>
    <div class="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
      <label class="grid gap-1"><span class="font-medium">Bucket</span><input v-model="form.bucket" class="field" name="bucket" required /></label>
      <label class="grid gap-1"><span class="font-medium">Region</span><input v-model="form.region" class="field" name="region" /></label>
    </div>
    <label class="grid gap-1"><span class="font-medium">Folder in the bucket</span><input v-model="form.prefix" class="field" name="prefix" placeholder="optional" /></label>
    <label class="flex items-center gap-2"><input v-model="form.pathStyle" type="checkbox" /> Path-style addressing</label>
    <label class="grid gap-1"><span class="font-medium">Access key ID</span><input v-model="form.accessKeyId" class="field" name="username" autocomplete="username" required /></label>
    <label class="grid gap-1"><span class="font-medium">Secret access key</span><input v-model="form.secretAccessKey" class="field" type="password" name="password" autocomplete="current-password" required /></label>
    <label class="flex items-center gap-2"><input v-model="remember" type="checkbox" aria-describedby="remember-hint" :disabled="!refs.length" /> Remember on this browser</label>
    <small v-if="drives.loaded && !refs.length" class="text-muted">Your user name is not known on this server, so the storage cannot be remembered.</small>
    <small id="remember-hint" class="text-muted">Anyone who can use this browser profile, or harmful code in this page, could read the key, and with it read or delete your backups. Use a key limited to this bucket.</small>
    <p v-if="error" role="alert" class="m-0 rounded-md border border-danger px-3 py-2 text-danger">{{ error }}</p>
    <p v-if="blocked" class="m-0 text-[13px] text-muted">Wait for the current work to finish, or cancel it.</p>
    <div class="flex justify-end gap-2">
      <button v-if="cancellable" type="button" class="btn" @click="emit('cancel')">Cancel</button>
      <button class="btn btn-primary" :disabled="busy || blocked || !drives.loaded">{{ busy ? 'Connecting…' : submitLabel }}</button>
    </div>
  </form>
</template>
