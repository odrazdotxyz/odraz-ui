import { baseOf } from '@/lib/format'
import type { Drive } from '@/lib/groups'
import { chooseFolder } from '@/stores/dialogs'
import { useDrives } from '@/stores/drives'
import { usePhotos } from '@/stores/photos'

/**
 * Asks which folder is the Photos folder and saves the choice (in the drive's own manifest). With `only` the
 * choice is for that drive (Change); otherwise it offers the writable personal drives that have none yet.
 */
export async function choosePhotosFolder(only?: Drive): Promise<boolean> {
  const drives = useDrives()
  const photos = usePhotos()
  const personal = drives.drives.filter((d) => d.kind === 'personal' && !d.readOnly)
  const free = personal.filter((d) => !photos.mappingOf(d.acct, d.id))
  const candidates = only ? [only] : free.length ? free : personal
  if (!candidates.length) return false
  const r = await chooseFolder({
    title: 'Choose the Photos folder',
    drives: candidates,
    start: only ? { acct: only.acct, drive: only.id } : undefined,
    hideOption: true,
    ok: (dir, d) => `Use ${dir === '/' ? d.name : baseOf(dir)}`,
  })
  if (!r) return false
  await photos.setFolder(r.drive.acct, r.drive.id, r.folder, r.hide)
  return true
}
