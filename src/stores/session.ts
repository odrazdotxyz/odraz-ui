import { defineStore } from 'pinia'
import { api, send, unwrap } from '@/api/client'
import type { components } from '@/api/schema'

export type Backend = {
  id: string
  vendor: string
  connected: boolean
  user?: string
  method?: string
  oidc: boolean
  demo: boolean
}
type Me = { authenticated: boolean; demo: boolean; backends: Backend[] }

export const useSession = defineStore('session', {
  state: () => ({ loaded: false, authenticated: false, demo: false, backends: [] as Backend[] }),
  getters: {
    connected: (s) => s.backends.filter((b) => b.connected),
    backend: (s) => (id: string) => s.backends.find((b) => b.id === id),
  },
  actions: {
    async refresh() {
      const me = (await unwrap(api.GET('/api/v1/me'))) as Me
      this.authenticated = me.authenticated
      this.demo = me.demo
      this.backends = me.backends ?? []
      this.loaded = true
    },
    /** Sign in to one server with a user name and an app token / app password. */
    async signIn(backend: string, username: string, token: string) {
      await send('POST', '/auth/apptoken', { body: JSON.stringify({ backend, username, token }), headers: { 'Content-Type': 'application/json' } })
      await this.refresh()
    },
    async demoSignIn(backend?: string) {
      await send('POST', backend ? `/auth/demo?backend=${encodeURIComponent(backend)}` : '/auth/demo')
      await this.refresh()
    },
    /** Forget one server. Disconnecting the last one ends the session (the gateway does that). */
    async disconnect(backend: string) {
      await send('POST', `/auth/disconnect?backend=${encodeURIComponent(backend)}`)
      await this.refresh()
    },
    markSignedOut() {
      this.authenticated = false
      this.backends = this.backends.map((b) => ({ ...b, connected: false }))
    },
  },
})

export type Drive = components['schemas']['Drive']
