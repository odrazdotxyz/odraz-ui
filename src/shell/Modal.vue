<script setup lang="ts">
import { onMounted, ref } from 'vue'
// A native <dialog>: focus is trapped and Escape closes it, with no extra library.
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
const el = ref<HTMLDialogElement>()
onMounted(() => el.value?.showModal())
</script>

<template>
  <dialog ref="el" :aria-label="title" class="m-auto w-[min(30rem,94vw)] rounded-xl border border-line bg-surface p-5 text-ink backdrop:bg-[var(--scrim)]" @close="emit('close')" @click.self="el?.close()">
    <h2 class="mb-3 text-[17px] font-semibold">{{ title }}</h2>
    <slot />
  </dialog>
</template>
