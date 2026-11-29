import type { OdrazApp } from '../registry'

/** Photos: the pictures and videos in the folders you chose, from every connected server, as a gallery or as folders. */
export const photosApp: OdrazApp = {
  id: 'photos',
  name: 'Photos',
  home: '/photos',
  routes: [
    { path: '/photos', name: 'photos-home', component: () => import('./PhotosView.vue') },
    { path: '/photos/f', name: 'photos-folder', component: () => import('./PhotosView.vue') },
    { path: '/photos/archive', name: 'archive-home', component: () => import('./archive/ArchiveView.vue') },
    { path: '/photos/archive/f', name: 'archive-folder', component: () => import('./archive/ArchiveView.vue') },
  ],
  nav: [
    { kind: 'item', id: 'photos', label: 'Photos', icon: 'image', to: '/photos', match: (path) => path.startsWith('/photos') && !path.startsWith('/photos/archive') },
    { kind: 'item', id: 'archive', label: 'Archive', icon: 'archive', to: '/photos/archive', indent: true, match: (path) => path.startsWith('/photos/archive') },
  ],
  settings: [
    { id: 'photos', component: () => import('./PhotosSettings.vue') },
    { id: 'archive', component: () => import('./archive/ArchiveSettings.vue') },
  ],
}
