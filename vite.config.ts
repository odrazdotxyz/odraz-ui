/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// In development the UI runs on :5173 and forwards the gateway's routes to it (same origin for the browser, as in
// production where the gateway serves this build). Point it elsewhere with ODRAZ_GATEWAY=http://host:port.
const gateway = process.env.ODRAZ_GATEWAY ?? 'http://localhost:8080'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    proxy: {
      '/api': gateway,
      '/auth': gateway,
      '/editor': gateway,
      '/healthz': gateway,
    },
  },
  build: { sourcemap: false, target: 'es2022' },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'], globals: false },
})
