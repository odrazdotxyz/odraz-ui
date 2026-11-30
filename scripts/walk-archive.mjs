// Drives a real browser (Chromium, or Firefox with BROWSER=firefox) through the Archive against real servers: archive,
// browse, restore, delete, rebuild and reconnecting, in light and dark, with screenshots, and in Chromium axe checks.
// It works only in folders of its own (walk-*) and removes them. Use throwaway servers: it deletes archived items.
//
//   cd ../archive-companion && eval "$(testenv/seed.sh)"      # OpenCloud, Nextcloud, MinIO
//   cd ../odraz-ui && pnpm build
//   (in ../odraz-gateway) go run ./cmd/odraz-gateway -listen 127.0.0.1:8191 -public-url http://localhost:8191 \
//       -web-dir ../odraz-ui/dist -archive-allow-private -auth-rate -1 -api-rate -1 \
//       -backend "vendor=opencloud,url=$ODRAZ_TEST_OPENCLOUD_URL,insecure=true" -backend "vendor=nextcloud,url=$ODRAZ_TEST_NEXTCLOUD_URL"
//   GATEWAY=http://localhost:8191 node scripts/walk-archive.mjs [outDir]
//
// ODRAZ_TEST_S3_* may name another test bucket (ODRAZ_TEST_S3_REGION where it needs one). It then keeps whatever
// versions that storage keeps, under walk-*, and the screenshots show the access key ID.
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium, expect, firefox } from '@playwright/test'

const env = (n) => {
  if (!process.env[n]) throw new Error(`${n} is not set`)
  return process.env[n]
}
const base = env('GATEWAY')
const outDir = process.argv[2] || './screenshots'
mkdirSync(outDir, { recursive: true })
const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
const SERVERS = [
  { id: 'opencloud', user: env('ODRAZ_TEST_OPENCLOUD_USER'), token: env('ODRAZ_TEST_OPENCLOUD_TOKEN') },
  { id: 'nextcloud', user: env('ODRAZ_TEST_NEXTCLOUD_USER'), token: env('ODRAZ_TEST_NEXTCLOUD_PASSWORD') },
]
const S3 = { endpoint: env('ODRAZ_TEST_S3_ENDPOINT'), bucket: env('ODRAZ_TEST_S3_BUCKET'), key: env('ODRAZ_TEST_S3_KEY'), secret: env('ODRAZ_TEST_S3_SECRET'), region: process.env.ODRAZ_TEST_S3_REGION ?? '' }
const CSRF = { 'X-Requested-With': 'odraz' }
const LONG = { timeout: 180_000 }

const inFirefox = process.env.BROWSER === 'firefox'
const browser = await (inFirefox ? firefox : chromium).launch()
let failures = 0

for (const scheme of ['light', 'dark']) {
  console.log(`== ${scheme}`)
  const context = await browser.newContext({ baseURL: base, viewport: { width: 1280, height: 820 } })
  await context.addInitScript((s) => localStorage.setItem('theme', JSON.stringify(s)), scheme)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && /Content Security Policy/i.test(m.text()) && errors.push(m.text()))
  const folder = `/walk-photos-${scheme}-${Date.now()}`
  const prefix = `walk-${scheme}-${Date.now()}`
  const drives = {}

  const step = async (name, fn) => {
    try {
      await fn()
      console.log(`ok   ${name}`)
    } catch (e) {
      failures++
      console.log(`FAIL ${name}: ${e.message.split('\n').slice(0, 6).join(' | ')}`)
      await page.screenshot({ path: `${outDir}/FAIL-${name.replace(/\W+/g, '-').slice(0, 40)}-${scheme}.png` }).catch(() => {})
    }
  }
  const shot = (name) => page.screenshot({ path: `${outDir}/${name}-${scheme}.png` })
  const axe = async (where) => {
    if (inFirefox) return // the checker crashes Playwright's Firefox on Settings: Chromium does these checks
    await page.evaluate(axeSource)
    const v = await page.evaluate(async () => (await window.axe.run(document)).violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target).join(' ')}`))
    if (v.length) throw new Error(`axe, ${where}: ${v.join('; ')}`)
  }
  const call = async (method, url, options = {}) => {
    const r = await context.request.fetch(url, { method, ...options, headers: { ...CSRF, ...options.headers } })
    if (!r.ok()) throw new Error(`${method} ${url.split('?')[0]}: ${r.status()} ${await r.text()}`)
    return r
  }
  const at = (acct, path, extra = {}) => new URLSearchParams({ acct, drive: drives[acct], path, ...extra }).toString()
  const signIn = async () => {
    for (const s of SERVERS) await call('POST', '/auth/apptoken', { data: { backend: s.id, username: s.user, token: s.token } })
  }
  const items = async () => (await (await call('GET', '/api/v1/archive/items')).json()).items.filter((i) => i.originalPath.startsWith(folder))
  const readFile = async (acct, path) => (await call('GET', `/api/v1/file?${at(acct, path)}`)).body()
  const tiles = (name, label) => page.getByRole('button', { name: `${name}, ${label}`, exact: true })
  const panel = () => page.locator('aside:not(#side-panel)')
  const confirm = (button) => page.getByRole('dialog').getByRole('button', { name: button, exact: true }).click()
  const strip = () => page.getByRole('region', { name: 'Archive progress' })
  const idle = async () => {
    await expect(strip()).not.toContainText('failed', { timeout: 100 }).catch(async (e) => {
      if (await strip().count()) throw e
    })
    await expect(strip()).toHaveCount(0, LONG)
  }
  const contents = {}

  await step('sign in to both servers and put pictures and a video there', async () => {
    await signIn()
    for (const d of (await (await call('GET', '/api/v1/drives')).json()).drives) if (d.kind === 'personal') drives[d.acct] = d.id
    if (Object.keys(drives).length !== 2) throw new Error(`personal drives: ${JSON.stringify(drives)}`)
    await page.goto('/')
    const made = await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 400 })
      const g = canvas.getContext('2d')
      const draw = (hue, text) => {
        g.fillStyle = `hsl(${hue} 60% 45%)`
        g.fillRect(0, 0, 640, 400)
        g.fillStyle = '#fff'
        g.font = '64px sans-serif'
        g.fillText(text, 40, 220)
      }
      const jpeg = (hue, text) => (draw(hue, text), canvas.toDataURL('image/jpeg', 0.9).split(',')[1])
      const one = jpeg(210, 'walk 1')
      const two = jpeg(30, 'walk 2')
      const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm;codecs=vp8' })
      const chunks = []
      recorder.ondataavailable = (e) => chunks.push(e.data)
      const stopped = new Promise((r) => (recorder.onstop = r))
      recorder.start()
      for (let i = 0; i < 30; i++) {
        draw(120, `video ${i}`)
        await new Promise((r) => setTimeout(r, 40))
      }
      recorder.stop()
      await stopped
      const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer())
      return { one, two, clip: btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')) }
    })
    Object.assign(contents, { [`${folder}/walk-1.jpg`]: Buffer.from(made.one, 'base64'), [`${folder}/walk-sub/walk-2.jpg`]: Buffer.from(made.two, 'base64'), [`${folder}/walk-clip.webm`]: Buffer.from(made.clip, 'base64') })
    for (const s of SERVERS) {
      await call('POST', `/api/v1/mkdir?${at(s.id, folder)}`)
      await call('POST', `/api/v1/mkdir?${at(s.id, `${folder}/walk-sub`)}`)
      for (const [path, data] of Object.entries(contents)) await call('PUT', `/api/v1/file?${at(s.id, path)}`, { data, headers: { 'Content-Type': 'application/octet-stream' } })
      await call('PUT', `/api/v1/photos/folder?${new URLSearchParams({ acct: s.id, drive: drives[s.id], folder, hide: '0' })}`)
    }
  })

  await step('archive the folder from Photos, connecting MinIO on the way', async () => {
    await page.goto('/#/photos')
    await page.reload()
    await page.getByRole('button', { name: 'Folders' }).click()
    const boxes = page.getByRole('list').getByRole('checkbox')
    await expect(boxes).toHaveCount(6, LONG)
    await page.waitForLoadState('networkidle') // a listing read again while ticking would drop the ticks
    for (let i = 0; i < 6; i++) await boxes.nth(i).click()
    await expect(page.getByRole('toolbar', { name: 'Selection' })).toContainText('6 selected')
    await page.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name: 'Archive' }).click()
    await expect(page.getByRole('dialog', { name: 'Archive 6 items?' })).toBeVisible(LONG)
    await shot('1-confirm')
    await confirm('Archive')
    const form = page.getByRole('dialog', { name: 'Connect your storage' })
    await expect(form).toBeVisible()
    await axe('the connect dialog')
    await form.getByLabel('Endpoint').fill(S3.endpoint)
    await form.getByLabel('Bucket', { exact: true }).fill(S3.bucket)
    await form.getByLabel('Region').fill(S3.region)
    await form.getByLabel('Folder in the bucket').fill(prefix)
    await form.getByLabel('Path-style addressing').check()
    await form.getByLabel('Access key ID').fill(S3.key)
    await form.getByLabel('Secret access key').fill(S3.secret)
    await form.getByLabel('Remember on this browser').check()
    await shot('2-connect')
    await form.getByRole('button', { name: 'Connect & archive' }).click()
    await expect(strip()).toBeVisible()
    await shot('3-progress')
    await idle()
    const got = await items()
    if (got.length !== 6) throw new Error(`${got.length} items archived`)
    const bad = got.filter((i) => i.placeholder || i.onServer)
    if (bad.length) throw new Error(`placeholder or still on the server: ${bad.map((i) => `${i.acct} ${i.originalPath}`).join(', ')}`)
    for (const s of SERVERS) {
      const r = await context.request.get(`/api/v1/file?${at(s.id, `${folder}/walk-1.jpg`)}`)
      if (r.status() !== 404) throw new Error(`the original is still on ${s.id}: ${r.status()}`)
    }
  })

  await step('browse the Archive, with real thumbnails and the video frame', async () => {
    await page.goto('/#/photos/archive')
    await expect(tiles('walk-1.jpg', 'archived')).toHaveCount(2, LONG)
    await expect(tiles('walk-clip.webm', 'video archived')).toHaveCount(2)
    await expect.poll(() => page.locator('[role=list] img').evaluateAll((all) => all.filter((i) => i.naturalWidth > 1).length), LONG).toBe(6)
    await axe('the Archive')
    await shot('4-archive')
    await tiles('walk-clip.webm', 'video archived').first().click()
    await expect(panel()).toContainText('only in your storage')
    await axe('the panel')
    await shot('5-panel')
    await page.keyboard.press('Escape')
  })

  await step('restore one, then delete its backup: the file stays', async () => {
    await tiles('walk-1.jpg', 'archived').first().click()
    await panel().getByRole('button', { name: 'Restore' }).click()
    await expect(tiles('walk-1.jpg', 'also on your server')).toHaveCount(1, LONG)
    await idle()
    const there = (await items()).find((i) => i.onServer)
    if (!(await readFile(there.acct, there.serverPath)).equals(contents[`${folder}/walk-1.jpg`])) throw new Error('the restored file differs')
    await shot('6-restored')
    await panel().getByRole('button', { name: 'Delete from archive' }).click()
    await expect(page.getByRole('dialog', { name: 'Delete the backup of walk-1.jpg?' })).toBeVisible(LONG)
    await shot('7-delete-backup')
    await confirm('Delete backup')
    await idle()
    await expect(tiles('walk-1.jpg', 'also on your server')).toHaveCount(0, LONG)
    if (!(await readFile(there.acct, there.serverPath)).equals(contents[`${folder}/walk-1.jpg`])) throw new Error('deleting the backup touched the file')
  })

  await step('delete an only copy, with the other warning', async () => {
    await tiles('walk-1.jpg', 'archived').click()
    await panel().getByRole('button', { name: 'Delete from archive' }).click()
    await expect(page.getByRole('dialog', { name: 'Delete walk-1.jpg for good?' })).toContainText('only copy')
    await confirm('Delete for good')
    await idle()
    await expect(tiles('walk-1.jpg', 'archived')).toHaveCount(0, LONG)
    if ((await items()).length !== 4) throw new Error('4 items expected')
  })

  await step('restore a folder; an edited file shows "archived" again', async () => {
    await page.getByRole('button', { name: 'Folders' }).click()
    const name = folder.slice(1)
    await page.getByRole('checkbox', { name: `Select folder ${name}` }).first().click()
    await expect(page.getByRole('toolbar', { name: 'Selection' })).toContainText('2 items selected')
    await page.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name: 'Restore' }).click()
    await expect.poll(async () => (await items()).filter((i) => i.onServer).length, LONG).toBe(2)
    await idle()
    const picture = (await items()).find((i) => i.onServer && i.kind === 'image')
    await call('PUT', `/api/v1/file?${at(picture.acct, picture.serverPath, { overwrite: '1' })}`, { data: Buffer.from('edited on the server'), headers: { 'Content-Type': 'application/octet-stream' } })
    await page.getByRole('button', { name: 'Gallery' }).click()
    await page.reload()
    await expect(tiles('walk-2.jpg', 'also on your server')).toHaveCount(0, LONG)
    await expect(tiles('walk-2.jpg', 'archived')).toHaveCount(2)
  })

  await step('Settings: check, and rebuild a lost entry with its thumbnail', async () => {
    const lost = (await items()).find((i) => !i.onServer && i.kind === 'video')
    for (const ext of ['json', 'jpg']) await call('DELETE', `/api/v1/entry?${at(lost.acct, `/.odraz/archive/photos/${lost.id}.${ext}`)}`)
    await page.goto('/#/settings')
    const card = page.getByRole('region', { name: 'Archive storage' })
    await card.getByRole('button', { name: 'Check' }).click()
    await expect(card.getByRole('status')).toContainText('It works.', LONG)
    await card.getByRole('button', { name: 'Rebuild archive list from storage' }).click()
    await expect(card.getByRole('status')).toContainText('1 item rebuilt.', LONG)
    await axe('Settings, connected')
    await shot('8-settings')
    const back = (await items()).find((i) => i.id === lost.id)
    if (!back || back.placeholder) throw new Error(`rebuilt: ${JSON.stringify(back)}`)
  })

  await step('sign out and in: the storage reconnects without typing', async () => {
    for (const [vendor, button] of [['OpenCloud', 'Disconnect'], ['Nextcloud', 'Disconnect and sign out']]) {
      await page.getByRole('button', { name: new RegExp(`${vendor}, signed in as`) }).click()
      await page.getByRole('menuitem', { name: button }).click()
    }
    await expect(page.getByLabel('User name')).toBeVisible(LONG)
    await signIn()
    await page.reload()
    await page.goto('/#/settings')
    await expect(page.getByRole('region', { name: 'Archive storage' })).toContainText(prefix, LONG)
  })

  await step('remove the storage: the form returns, and Restore asks to connect', async () => {
    const card = page.getByRole('region', { name: 'Archive storage' })
    await card.getByRole('button', { name: 'Remove' }).click()
    await confirm('Remove')
    await expect(card.getByLabel('Secret access key')).toHaveValue('', LONG)
    await axe('Settings, not connected')
    await page.goto('/#/photos/archive')
    await tiles('walk-clip.webm', 'video archived').first().click()
    await panel().getByRole('button', { name: 'Restore' }).click()
    const form = page.getByRole('dialog', { name: 'Connect your storage' })
    await expect(form.getByLabel('Bucket', { exact: true })).toHaveValue(S3.bucket, LONG)
    await expect(form.getByLabel('Folder in the bucket')).toHaveValue(prefix)
    await axe('the connect dialog from the Archive')
    await shot('9-reconnect')
    await confirm('Cancel')
  })

  await step('no page error, nothing blocked by the content security policy', async () => {
    if (errors.length) throw new Error(errors.join('; '))
  })

  await step('clean up', async () => {
    await call('PUT', '/api/v1/archive/target', { data: { endpoint: S3.endpoint, region: S3.region, bucket: S3.bucket, prefix, pathStyle: true, accessKeyId: S3.key, secretAccessKey: S3.secret } })
    const left = await items()
    if (left.length) {
      let job = await (await call('POST', '/api/v1/archive/jobs', { data: { kind: 'delete', items: left.map((i) => ({ acct: i.acct, drive: i.drive, id: i.id })) } })).json()
      await expect.poll(async () => (job = await (await call('GET', `/api/v1/archive/jobs/${job.id}`)).json()).state, LONG).toBe('done')
    }
    for (const s of SERVERS) {
      await call('DELETE', `/api/v1/entry?${at(s.id, folder, { recursive: '1' })}`)
      await call('DELETE', `/api/v1/photos/folder?${new URLSearchParams({ acct: s.id, drive: drives[s.id] })}`)
    }
    if ((await items()).length) throw new Error('items are left')
  })
  await context.close()
}

await browser.close()
console.log(failures ? `${failures} step(s) failed` : 'every step passed')
process.exit(failures ? 1 : 0)
