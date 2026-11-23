<script setup lang="ts">
import { onMounted, ref } from 'vue'
// A native <dialog>: focus is trapped and Escape closes it, with no extra library.
defineProps<{ title: string; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const el = ref<HTMLDialogElement>()
onMounted(() => el.value?.showModal())
</script>

<template>
  <dialog ref="el" :aria-label="title" :class="wide ? 'w-[min(60rem,96vw)]' : 'w-[min(30rem,94vw)]'" class="m-auto rounded-xl border border-line bg-surface p-5 text-ink backdrop:bg-[var(--scrim)]" @close="emit('close')" @click.self="el?.close()">
    <h2 class="mb-3 text-[17px] font-semibold">{{ title }}</h2>
    <slot />
  </dialog>
</template>
