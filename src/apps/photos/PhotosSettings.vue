<script setup lang="ts">
import { computed } from 'vue'
import { vendorName } from '@/lib/groups'
import { useDrives } from '@/stores/drives'
import { usePhotos } from '@/stores/photos'
import { useToasts } from '@/stores/toasts'
import Icon from '@/shell/Icon.vue'
import VendorBadge from '@/shell/VendorBadge.vue'
import { choosePhotosFolder } from './choose'

const photos = usePhotos()
const drives = useDrives()
const toasts = useToasts()
const personal = computed(() => drives.drives.filter((d) => d.kind === 'personal' && !d.readOnly))
const unmapped = computed(() => personal.value.filter((d) => !photos.mappingOf(d.acct, d.id)))
const label = (acct: string, id: string) => {
  const d = drives.byId(acct, id)
  return d ? `${vendorName(d.vendor)} · ${d.name}` : acct
}
const guard = async (fn: () => Promise<unknown>) => {
  try {
    await fn()
  } catch (e) {
    toasts.fail(e)
  }
}
</script>

<template>
  <section class="card p-5" aria-labelledby="photos-h">
    <h2 id="photos-h" class="m-0 mb-1 text-base font-semibold">Photos</h2>
    <p class="m-0 mb-3 text-muted">The Photos section shows the pictures and videos in the folders you choose here, from every server. Nothing is moved or renamed: the choice is stored in each server's own <code>.odraz/manifest.json</code>.</p>
    <div v-for="m in photos.mappings" :key="m.acct + m.drive" class="flex flex-wrap items-center gap-3 border-t border-line py-2.5 first:border-t-0">
      <VendorBadge :vendor="drives.byId(m.acct, m.drive)?.vendor ?? ''" :size="20" />
      <div class="min-w-0 flex-1"><b class="block truncate font-medium">{{ m.folder }}</b><small class="text-muted">{{ label(m.acct, m.drive) }}</small></div>
      <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" :checked="m.hideInFiles" @change="guard(() => photos.setFolder(m.acct, m.drive, m.folder, ($event.target as HTMLInputElement).checked))" /> Hide from Personal</label>
      <button type="button" class="btn btn-small" :disabled="!drives.byId(m.acct, m.drive)" @click="guard(() => choosePhotosFolder(drives.byId(m.acct, m.drive)))">Change</button>
      <button type="button" class="btn btn-small" @click="guard(() => photos.unset(m.acct, m.drive))">Remove</button>
    </div>
    <p v-if="!photos.mappings.length" class="m-0 py-2 text-muted">No folder chosen yet.</p>
    <p v-if="photos.problems.length" class="m-0 py-2 text-[13px] text-muted">A server has a <code>.odraz/manifest.json</code> this page cannot read (invalid, or written by a newer client). It is left untouched.</p>
    <p v-if="!personal.length" class="m-0 pt-2 text-muted">Connect a server first (the round buttons in the top bar).</p>
    <div v-else-if="unmapped.length" class="pt-2">
      <button type="button" class="btn" @click="guard(() => choosePhotosFolder())"><Icon name="folderPlus" /> {{ photos.mappings.length ? `Add a folder on ${unmapped.length === 1 ? vendorName(unmapped[0]!.vendor) : 'another server'}` : 'Choose folder…' }}</button>
    </div>
  </section>
</template>
