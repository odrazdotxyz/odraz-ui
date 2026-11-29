import { collectMedia, confirmArchive, type Picked } from '@/lib/archive'
import { useArchive } from '@/stores/archive'
import { useArchiveQueue } from '@/stores/archiveQueue'
import { confirmBox } from '@/stores/dialogs'
import { useToasts } from '@/stores/toasts'
import { listFolder } from '../../drive/browse'

/** Archive what is selected: find the pictures and videos, ask, connect a storage if there is none, queue them. */
export async function archiveSelection(picked: Picked[]): Promise<boolean> {
  const archive = useArchive()
  const queue = useArchiveQueue()
  const toasts = useToasts()
  try {
    const files = await collectMedia(picked, listFolder)
    if (!files.length) {
      toasts.show('No pictures or videos to archive.')
      return false
    }
    if (!(await confirmBox(confirmArchive(files, picked.some((p) => p.isDir))))) return false
    const n = files.length
    if (!(await archive.ensureConnected(`Needed to archive ${n} ${n === 1 ? 'item' : 'items'}.`, undefined, 'Connect & archive'))) return false
    queue.start('archive', files.map((f) => ({ acct: f.acct, drive: f.drive, name: f.name, path: f.path, video: f.kind === 'video' })))
    return true
  } catch (e) {
    toasts.fail(e)
    return false
  }
}
