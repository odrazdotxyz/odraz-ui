<script setup lang="ts">
import { nextTick, watch } from 'vue'
import { vendorName } from '@/lib/groups'
import { useEditor } from '@/stores/editor'

// A full-page layer holding the editor's own page (an iframe the editor script creates). The bar is ours.
const editor = useEditor()
let instance: { destroyEditor(): void } | null = null

watch(
  () => editor.current,
  async (cur) => {
    if (!cur) {
      try {
        instance?.destroyEditor()
      } catch {
        /* already gone */
      }
      instance = null
      document.body.classList.remove('overflow-hidden')
      return
    }
    document.body.classList.add('overflow-hidden')
    await nextTick()
    try {
      instance = new window.DocsAPI!.DocEditor('oo-host', { ...cur.session.config, width: '100%', height: '100%' })
    } catch (e) {
      editor.current = null
      throw e
    }
  },
)
</script>

<template>
  <div v-if="editor.current" class="fixed inset-0 z-50 flex flex-col bg-page" role="dialog" :aria-label="`Editing ${editor.current.entry.name}`">
    <div class="flex items-center gap-3 border-b border-line bg-surface px-4 py-2">
      <b>{{ editor.current.entry.name }}</b>
      <span class="text-[13px] text-muted">{{ editor.current.session.mode === 'edit' ? 'Editing' : 'View only' }} · saved to {{ vendorName(editor.current.entry.vendor) }}</span>
      <span class="flex-1" />
      <button type="button" class="btn btn-primary" @click="editor.close()">Close</button>
    </div>
    <div id="oo-host" class="min-h-0 flex-1" />
  </div>
</template>

<style>
#oo-host,
#oo-host iframe {
  width: 100%;
  height: 100%;
  border: 0;
}
</style>
