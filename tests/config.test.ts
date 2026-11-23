import { describe, expect, it } from 'vitest'
import { applyConfig, defaultConfig, loadConfig } from '@/lib/config'

const answer = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch

describe('config', () => {
  it('falls back to the neutral default when there is no config', async () => {
    expect(await loadConfig(answer({}, false))).toEqual(defaultConfig)
    expect(await loadConfig((async () => { throw new Error('offline') }) as typeof fetch)).toEqual(defaultConfig)
  })
  it('reads the name and the brand assets', async () => {
    const c = await loadConfig(answer({ name: 'Acme', logo: '/a.svg', logoDark: '/b.svg', favicon: '/f.svg', theme: '/t.css' }))
    expect(c).toEqual({ name: 'Acme', logo: '/a.svg', logoDark: '/b.svg', favicon: '/f.svg', theme: '/t.css' })
  })
  it('accepts only same-origin, root-relative asset URLs', async () => {
    const c = await loadConfig(answer({ logo: 'https://evil.example/x.svg', theme: '//evil.example/t.css', favicon: 'javascript:alert(1)', logoDark: '/ok.svg' }))
    expect(c.logo).toBeUndefined()
    expect(c.theme).toBeUndefined()
    expect(c.favicon).toBeUndefined()
    expect(c.logoDark).toBe('/ok.svg')
  })
  it('applies the title, favicon and theme once', () => {
    document.head.innerHTML = '<link rel="icon" href="/favicon.svg">'
    applyConfig({ name: 'Acme', favicon: '/f.svg', theme: '/t.css' })
    applyConfig({ name: 'Acme', favicon: '/f.svg', theme: '/t.css' })
    expect(document.title).toBe('Acme')
    expect(document.querySelector('link[rel=icon]')!.getAttribute('href')).toBe('/f.svg')
    expect(document.querySelectorAll('link[data-brand-theme]')).toHaveLength(1)
  })
})
