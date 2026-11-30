<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import Modal from '@/shell/Modal.vue'
import { useArchive } from '@/stores/archive'
import ConnectForm from './ConnectForm.vue'

// Asked for where it is needed, so that what was selected is not lost on a trip to Settings.
const archive = useArchive()

// The question belongs to the page that asked it: going elsewhere answers no.
const route = useRoute()
const drop = () => archive.prompt && archive.answerPrompt(false)
watch(() => route.fullPath, drop)
onBeforeUnmount(drop)
</script>

<template>
  <Modal v-if="archive.prompt" title="Connect your storage" @close="archive.answerPrompt(false)">
    <p class="mb-3 mt-0 text-muted">{{ archive.prompt.reason }}</p>
    <ConnectForm :prefill="archive.prompt.prefill" :submit-label="archive.prompt.submit ?? 'Connect'" @done="archive.answerPrompt(true)" @cancel="archive.answerPrompt(false)" />
  </Modal>
</template>
