<script setup lang="ts">
import Modal from '@/shell/Modal.vue'
import { useArchive } from '@/stores/archive'
import ConnectForm from './ConnectForm.vue'

// Asked for where it is needed, so that what was selected is not lost on a trip to Settings.
const archive = useArchive()
</script>

<template>
  <Modal v-if="archive.prompt" title="Connect your storage" @close="archive.answerPrompt(false)">
    <p class="mb-3 mt-0 text-muted">{{ archive.prompt.reason }}</p>
    <ConnectForm :prefill="archive.prompt.prefill" :submit-label="archive.prompt.submit ?? 'Connect'" @done="archive.answerPrompt(true)" @cancel="archive.answerPrompt(false)" />
  </Modal>
</template>
