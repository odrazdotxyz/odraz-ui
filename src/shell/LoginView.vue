<script setup lang="ts">
import { computed, ref } from 'vue'
import { loginUrl } from '@/api/urls'
import { vendorName } from '@/lib/groups'
import { useSession } from '@/stores/session'
import type { AppConfig } from '@/lib/config'
import BrandLogo from './BrandLogo.vue'
import SignInForm from './SignInForm.vue'
import ThemeSwitch from './ThemeSwitch.vue'

const props = defineProps<{ config: AppConfig }>()
const session = useSession()
const error = ref('')
const oidc = computed(() => session.backends.filter((b) => b.oidc))

async function demo() {
  error.value = ''
  try {
    await session.demoSignIn()
  } catch (e) {
    error.value = (e as Error).message
  }
}
</script>

<template>
  <main class="grid min-h-full place-items-center p-6">
    <div class="absolute right-4 top-3"><ThemeSwitch /></div>
    <div class="card w-full max-w-sm p-8">
      <BrandLogo :config="props.config" class="mb-4 h-10" />
      <h1 class="m-0 mb-1 text-[22px] font-semibold">{{ props.config.name }}</h1>
      <p class="m-0 mb-5 text-muted">Your files and photos from the servers you already use, in one place.</p>
      <div class="grid gap-3">
        <button v-if="session.demo" class="btn btn-primary" type="button" @click="demo">Try the demo</button>
        <a v-for="b in oidc" :key="b.id" :href="loginUrl(b.id)" class="btn" :class="{ 'btn-primary': !session.demo }">Sign in with {{ vendorName(b.vendor) }}'s login</a>
      </div>
      <p v-if="error" role="alert" class="mt-3 text-[13px] text-danger">{{ error }}</p>
      <template v-if="session.backends.length">
        <div v-if="session.demo || oidc.length" class="my-4 flex items-center gap-3 text-[13px] text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or with a user name and an app password or token</div>
        <SignInForm :backends="session.backends" @done="() => {}" />
      </template>
    </div>
  </main>
</template>
