<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { vendorName } from '@/lib/groups'
import { useDialogs } from '@/stores/dialogs'
import FolderPicker from './FolderPicker.vue'
import Modal from './Modal.vue'
import PreviewBody from './PreviewBody.vue'
import VendorBadge from './VendorBadge.vue'

// Shows whichever dialog the dialogs store asks for. Any way of closing (Escape, Cancel, backdrop) answers null.
const d = useDialogs()
const cur = computed(() => d.current)
const text = ref('')
const pick = ref(0)
watch(cur, (c) => {
  if (c?.kind === 'text') text.value = c.value ?? ''
  if (c?.kind === 'drive') pick.value = Math.max(0, c.drives.findIndex((x) => c.preferred && x.acct === c.preferred.acct && x.id === c.preferred.drive))
})
const close = () => d.answer(null)
const title = computed(() => {
  const c = cur.value
  return !c ? '' : c.kind === 'preview' ? c.entry.name : c.title
})
</script>

<template>
  <Modal v-if="cur" :key="JSON.stringify(cur, (k, v) => (typeof v === 'function' ? 'fn' : v))" :title="title" :wide="cur.kind === 'preview' || cur.kind === 'folder'" @close="close">
    <form v-if="cur.kind === 'text'" class="grid gap-3" @submit.prevent="d.answer(text.trim())">
      <input v-model="text" type="text" class="field" :aria-label="cur.label" autofocus @focus="($event.target as HTMLInputElement).select()" />
      <div class="flex justify-end gap-2">
        <button type="button" class="btn" @click="close">Cancel</button>
        <button class="btn btn-primary">{{ cur.ok ?? 'OK' }}</button>
      </div>
    </form>
    <div v-else-if="cur.kind === 'confirm'" class="grid gap-4">
      <p class="m-0 text-muted">{{ cur.message }}</p>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn" @click="close">Cancel</button>
        <button type="button" class="btn" :class="cur.danger ? 'btn-danger' : 'btn-primary'" @click="d.answer(true)">{{ cur.ok }}</button>
      </div>
    </div>
    <form v-else-if="cur.kind === 'drive'" class="grid gap-3" @submit.prevent="d.answer(cur.drives[pick])">
      <label v-for="(dr, i) in cur.drives" :key="dr.acct + dr.id" class="flex cursor-pointer items-center gap-2.5 rounded-md border border-line px-3 py-2 hover:bg-hover">
        <input v-model.number="pick" type="radio" name="drive" :value="i" />
        <VendorBadge :vendor="dr.vendor" :size="18" />
        <span><b>{{ vendorName(dr.vendor) }}</b> · {{ dr.name }}</span>
      </label>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn" @click="close">Cancel</button>
        <button class="btn btn-primary">Continue</button>
      </div>
    </form>
    <FolderPicker v-else-if="cur.kind === 'folder'" :drives="cur.drives" :start="cur.start" :start-dir="cur.startDir" :ok="cur.ok" :allow-root="cur.allowRoot" :hide-option="cur.hideOption" @pick="d.answer($event)" @cancel="close" />
    <PreviewBody v-else-if="cur.kind === 'preview'" :entry="cur.entry" @close="close" />
  </Modal>
</template>
