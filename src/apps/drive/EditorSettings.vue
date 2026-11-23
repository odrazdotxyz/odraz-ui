<script setup lang="ts">
import { ref } from 'vue'
import { useEditor } from '@/stores/editor'
import { useToasts } from '@/stores/toasts'

// The document editor server: the operator's (shown read-only) or the user's own. The secret is write-only: the
// gateway never sends it back, only whether one is saved.
const editor = useEditor()
const toasts = useToasts()
const url = ref(editor.status.url ?? '')
const secret = ref('')
const result = ref('')
const busy = ref(false)

async function check() {
  result.value = 'Checking…'
  try {
    const r = await editor.check()
    result.value = r.ok ? 'Connected: the editor answers and accepts the secret.' : (r.error ?? 'Not working.')
  } catch (e) {
    result.value = (e as Error).message
  }
}
async function save() {
  busy.value = true
  try {
    await editor.saveOwn(url.value, secret.value)
    location.reload() // the page's security policy names the editor's address: reload so it takes effect
  } catch (e) {
    result.value = (e as Error).message
    busy.value = false
  }
}
async function remove() {
  try {
    await editor.removeOwn()
    location.reload()
  } catch (e) {
    toasts.fail(e)
  }
}
</script>

<template>
  <section class="card p-5" aria-labelledby="editor-h">
    <h2 id="editor-h" class="m-0 mb-1 text-base font-semibold">Document editor</h2>
    <template v-if="editor.status.locked">
      <p class="m-0 mb-3 text-muted">Managed by your administrator. Word, spreadsheet, presentation and PDF files open in the editor at <code>{{ editor.status.url }}</code>.</p>
      <div><button type="button" class="btn btn-small" @click="check">Check connection</button></div>
    </template>
    <template v-else>
      <p class="m-0 mb-3 text-muted">
        Open and edit Word, Excel, PowerPoint, OpenDocument and text files from any server, and view PDFs. You run the editor (an ONLYOFFICE Document Server) yourself; give its address and the secret it signs with. Documents are saved back to the server they came from. The secret stays on the gateway and is never sent back to this page.{{ editor.status.persistent ? '' : ' It is kept in memory, so it is lost when the gateway restarts.' }}
      </p>
      <form class="grid gap-3" @submit.prevent="save">
        <label class="grid gap-1"><span class="text-[13px] text-muted">Editor server</span><input v-model="url" class="field" type="text" placeholder="https://office.example.com" autocomplete="off" /></label>
        <label class="grid gap-1"><span class="text-[13px] text-muted">Secret</span><input v-model="secret" class="field" type="password" :placeholder="editor.status.secretSet ? 'Saved (leave empty to keep it)' : 'The editor’s JWT secret'" autocomplete="off" /></label>
        <div class="flex flex-wrap gap-2">
          <button class="btn btn-primary" :disabled="busy">Save</button>
          <button v-if="editor.status.url" type="button" class="btn" @click="remove">Remove</button>
          <button v-if="editor.status.configured" type="button" class="btn btn-small" @click="check">Check connection</button>
        </div>
      </form>
    </template>
    <p v-if="result" role="status" class="m-0 mt-3 text-[13px] text-muted">{{ result }}</p>
  </section>
</template>
