import { defineStore } from 'pinia'

export type Theme = 'system' | 'light' | 'dark'
const read = <T>(k: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(k)
    return v === null ? fallback : (JSON.parse(v) as T)
  } catch {
    return fallback
  }
}
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* private mode: the choice just is not remembered */
  }
}

/** Applies a theme to <html>: light and dark are forced; system removes the attribute so the media query decides. */
export function applyTheme(t: Theme, root: HTMLElement = document.documentElement): void {
  if (t === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', t)
}

export const useUi = defineStore('ui', {
  state: () => ({
    theme: read<Theme>('theme', 'system'),
    navOpen: { drives: true, ...read<Record<string, boolean>>('navOpen', {}) } as Record<string, boolean>,
    showHidden: false,
    systemDark: typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches,
    drawer: false, // the side panel as a drawer on narrow screens
    photoView: read<'gallery' | 'folders'>('photoView', 'gallery'),
    archiveView: read<'gallery' | 'folders'>('archiveView', 'gallery'),
  }),
  getters: {
    /** Whether the page is dark now: forced by the theme choice, or following the system. */
    isDark: (s) => s.theme === 'dark' || (s.theme === 'system' && s.systemDark),
  },
  actions: {
    setTheme(t: Theme) {
      this.theme = t
      write('theme', t)
      applyTheme(t)
    },
    setPhotoView(v: 'gallery' | 'folders') {
      this.photoView = v
      write('photoView', v)
    },
    setArchiveView(v: 'gallery' | 'folders') {
      this.archiveView = v
      write('archiveView', v)
    },
    setDrawer(open: boolean) {
      this.drawer = open
    },
    toggleNav(id: string) {
      this.navOpen[id] = !this.navOpen[id]
      write('navOpen', this.navOpen)
    },
  },
})
