import { confirmBox, askText, chooseFolder } from '@/stores/dialogs'
import { useDrives } from '@/stores/drives'
import { useToasts } from '@/stores/toasts'
import { useUploads } from '@/stores/uploads'
import { parentOf } from '@/lib/format'
import type { Entry } from './browse'
import { createFolder, moveOrCopy, removeEntries, renameEntry, uploadFile, type Target } from './ops'
import type { useSelection } from './selection'

/**
 * What a person can do to entries and where they can add things, shared by every view that lists files (Drive,
 * Photos). The view says how to reload itself, and where new things go; this does the asking and the telling.
 */
export function useFileActions(o: { reload: () => Promise<void>; selection: ReturnType<typeof useSelection> }) {
  const drives = useDrives()
  const toasts = useToasts()
  const uploads = useUploads()
  const refresh = () => Promise.all([o.reload(), drives.refresh().catch(() => {})])

  async function newFolder(target: Target | null) {
    if (!target) return
    const name = await askText({ title: 'New folder', label: 'Folder name', ok: 'Create' })
    if (!name) return
    try {
      await createFolder(target, name)
      toasts.show(`Created ${name}`)
      await o.reload()
    } catch (e) {
      toasts.fail(e)
    }
  }

  async function upload(list: File[], target: Target | null) {
    if (!target || !list.length) return
    let ok = 0
    for (const file of list) {
      const id = uploads.start(file.name)
      const prog = (f: number) => uploads.progress(id, f)
      try {
        try {
          await uploadFile(file, target, false, prog)
        } catch (e) {
          if ((e as { code?: string }).code !== 'exists') throw e
          if (!(await confirmBox({ title: 'Replace file?', message: `“${file.name}” already exists in this folder.`, ok: 'Replace', danger: true }))) continue
          await uploadFile(file, target, true, prog)
        }
        ok++
      } catch (e) {
        toasts.fail(new Error(`${file.name}: ${(e as Error).message}`))
      } finally {
        uploads.finish(id)
      }
    }
    if (ok) toasts.show(`Uploaded ${ok} ${ok === 1 ? 'file' : 'files'}`)
    await refresh()
  }

  async function rename(e: Entry) {
    const name = await askText({ title: 'Rename', label: 'New name', value: e.name, ok: 'Rename' })
    if (!name || name === e.name) return
    try {
      await renameEntry(e, name)
      toasts.show(`Renamed to ${name}`)
      await o.reload()
    } catch (x) {
      toasts.fail(x)
    }
  }

  async function moveCopy(kind: 'move' | 'copy', items: Entry[]) {
    const ds = drives.drives.filter((d) => !d.readOnly)
    const first = items[0]
    if (!first || !ds.length) return
    const verb = kind === 'move' ? 'Move' : 'Copy'
    const dest = await chooseFolder({
      title: `${verb} ${items.length === 1 ? `“${first.name}”` : `${items.length} items`} to`,
      drives: ds,
      start: { acct: first.acct, drive: first.drive },
      startDir: first.isSpace ? '/' : parentOf(first.path),
      allowRoot: true,
      ok: (dir, d) => `${verb} to ${dir === '/' ? d.name : dir.slice(dir.lastIndexOf('/') + 1)}`,
    })
    if (!dest) return
    if (items.some((e) => e.acct !== dest.drive.acct || e.drive !== dest.drive.id)) toasts.show(`${kind === 'move' ? 'Moving' : 'Copying'} between servers goes through the gateway and can take a while…`)
    const r = await moveOrCopy(kind, items, { acct: dest.drive.acct, drive: dest.drive.id, dir: dest.folder })
    if (r.done) toasts.show(`${kind === 'move' ? 'Moved' : 'Copied'} ${r.done} ${r.done === 1 ? 'item' : 'items'}`)
    r.failed.forEach((f) => toasts.show(`${f.name}: ${f.message}`, true))
    o.selection.clear()
    await refresh()
  }

  async function remove(items: Entry[]) {
    const one = items.length === 1 ? items[0]! : null
    const ok = await confirmBox({
      title: one ? `Delete ${one.isDir ? 'folder' : 'file'}?` : `Delete ${items.length} items?`,
      message: one ? `“${one.name}”${one.isDir ? ' and everything in it' : ''} will be deleted.` : 'They, and everything inside any folders, will be deleted.',
      ok: 'Delete',
      danger: true,
    })
    if (!ok) return
    const r = await removeEntries(items)
    if (r.done) toasts.show(`Deleted ${r.done} ${r.done === 1 ? 'item' : 'items'}`)
    r.failed.forEach((f) => toasts.show(`${f.name}: ${f.message}`, true))
    o.selection.clear()
    await refresh()
  }

  return { newFolder, upload, rename, moveCopy, remove }
}
