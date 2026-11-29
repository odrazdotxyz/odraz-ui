import { archivedIn, confirmDelete, sameStorage, type ArchivedItem } from '@/lib/archive'
import { baseOf } from '@/lib/format'
import { storageOf, useArchive } from '@/stores/archive'
import { useArchiveQueue, type Unit } from '@/stores/archiveQueue'
import { confirmBox } from '@/stores/dialogs'
import { useToasts } from '@/stores/toasts'

/** The picked items, and folders meaning everything archived under them. */
export type Picked = Parameters<typeof archivedIn>[1]

export const ONE_STORAGE = 'These are kept in different storages. Do one storage at a time.'
export const spansStorages = (items: ArchivedItem[]): boolean => items.some((i) => !sameStorage(storageOf(i.target), storageOf(items[0]!.target)))

const unit = (i: ArchivedItem): Unit => ({ acct: i.acct, drive: i.drive, id: i.id, name: baseOf(i.originalPath), originalPath: i.originalPath })
const count = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`

/** True once the storage these items are in is connected; asks for it if need be. */
async function connectedFor(items: ArchivedItem[], verb: 'restore' | 'delete'): Promise<boolean> {
  if (spansStorages(items)) {
    useToasts().show(ONE_STORAGE, true)
    return false
  }
  return useArchive().ensureConnected(`Needed to ${verb} ${count(items.length)}.`, storageOf(items[0]!.target), `Connect & ${verb}`)
}

/** Brings back what is not on the server already. True if anything was queued. */
export async function restoreItems(picked: Picked): Promise<boolean> {
  try {
    const items = archivedIn(useArchive().items, picked).filter((i) => !i.onServer)
    if (!items.length || !(await connectedFor(items, 'restore'))) return false
    useArchiveQueue().start('restore', items.map(unit))
    return true
  } catch (e) {
    useToasts().fail(e)
    return false
  }
}

/**
 * Deletes from the archive. The list is read again first: the question, and what the gateway is told about files
 * that stay, rest on what is true now.
 */
export async function deleteItems(picked: Picked): Promise<boolean> {
  const archive = useArchive()
  const toasts = useToasts()
  try {
    await archive.refreshItems()
    const items = archivedIn(archive.items, picked)
    if (!items.length) {
      toasts.show('There is nothing left to delete.')
      return false
    }
    if (spansStorages(items)) {
      toasts.show(ONE_STORAGE, true)
      return false
    }
    if (!(await confirmBox({ ...confirmDelete(items), danger: true })) || !(await connectedFor(items, 'delete'))) return false
    useArchiveQueue().start('delete', items.map((i) => ({ ...unit(i), keepsFile: i.onServer })))
    return true
  } catch (e) {
    toasts.fail(e)
    return false
  }
}
