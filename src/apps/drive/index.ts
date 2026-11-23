import type { OdrazApp } from '../registry'
import { CATEGORIES, categoryOfKind } from '@/lib/groups'
import { useDrives } from '@/stores/drives'

/** Drive: the files of every connected server, in Personal, Teams and Shared. */
export const driveApp: OdrazApp = {
  id: 'drive',
  name: 'Drive',
  home: '/drive/personal',
  routes: [
    { path: '/drive/f', name: 'drive-folder', component: () => import('./DriveView.vue') },
    { path: '/drive/:cat(personal|teams|shared)', name: 'drive-category', component: () => import('./DriveView.vue') },
  ],
  settings: [{ id: 'editor', component: () => import('./EditorSettings.vue') }],
  nav: [
    {
      kind: 'group',
      id: 'drives',
      label: 'Drives',
      icon: 'hardDrive',
      items: CATEGORIES.map((c) => ({
        label: c.label,
        to: `/drive/${c.id}`,
        sub: () => useDrives().summary(c.id),
        // a folder belongs to the group its drive belongs to
        match: (path: string, query: Record<string, unknown>) =>
          path === `/drive/${c.id}` || (path === '/drive/f' && categoryOfKind(useDrives().byId(String(query.acct), String(query.drive))?.kind ?? 'other') === c.id),
      })),
    },
  ],
}
