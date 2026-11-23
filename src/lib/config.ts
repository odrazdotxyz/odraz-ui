/** Deployment settings, read from /config.json next to the app (optional). A brand pack ships one (see packs/). */
export interface AppConfig {
  /** Shown in the top bar and the page title. */
  name: string
  /** A logo image URL, for light backgrounds (optional). */
  logo?: string
  /** The logo for dark backgrounds (optional; falls back to `logo`). */
  logoDark?: string
  /** A favicon URL (optional). */
  favicon?: string
  /** A CSS file that overrides the design tokens (optional). */
  theme?: string
}

export const defaultConfig: AppConfig = { name: 'Files' }

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined)

/** Only same-origin, root-relative URLs are accepted for assets: a config file cannot point the page elsewhere. */
const local = (v: unknown): string | undefined => {
  const s = str(v)
  return s && s.startsWith('/') && !s.startsWith('//') ? s : undefined
}

export async function loadConfig(fetcher: typeof fetch = fetch): Promise<AppConfig> {
  try {
    const res = await fetcher('/config.json', { credentials: 'same-origin' })
    if (!res.ok) return defaultConfig
    const j = (await res.json()) as Record<string, unknown>
    return {
      name: str(j.name) ?? defaultConfig.name,
      logo: local(j.logo),
      logoDark: local(j.logoDark),
      favicon: local(j.favicon),
      theme: local(j.theme),
    }
  } catch {
    return defaultConfig
  }
}

/** Applies what the config asks of the page: the title, the favicon and the theme stylesheet. */
export function applyConfig(c: AppConfig, doc: Document = document): void {
  doc.title = c.name
  if (c.favicon) {
    let link = doc.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!link) {
      link = doc.createElement('link')
      link.rel = 'icon'
      doc.head.append(link)
    }
    link.href = c.favicon
  }
  if (c.theme && !doc.querySelector('link[data-brand-theme]')) {
    const link = doc.createElement('link')
    link.rel = 'stylesheet'
    link.href = c.theme
    link.dataset.brandTheme = ''
    doc.head.append(link)
  }
}
