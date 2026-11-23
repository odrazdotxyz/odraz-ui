/** Deployment settings, read from /config.json next to the app (optional). */
export interface AppConfig {
  /** Shown in the top bar and the page title. */
  name: string
  /** A logo image URL shown next to the name (optional). */
  logo?: string
}

export const defaultConfig: AppConfig = { name: 'Files' }

export async function loadConfig(fetcher: typeof fetch = fetch): Promise<AppConfig> {
  try {
    const res = await fetcher('/config.json', { credentials: 'same-origin' })
    if (!res.ok) return defaultConfig
    const j = (await res.json()) as Partial<AppConfig>
    return { ...defaultConfig, ...(typeof j.name === 'string' ? { name: j.name } : {}), ...(typeof j.logo === 'string' ? { logo: j.logo } : {}) }
  } catch {
    return defaultConfig
  }
}
