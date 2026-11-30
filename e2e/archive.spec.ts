import { expect, test, type Page } from '@playwright/test'
import { STORAGE, type FakeGateway, type FakeOptions } from './fakeGateway'
import { noAxeViolations, start } from './support'

const FOLDER = { acct: 'nextcloud', drive: 'personal', folder: '/Photos', hideInFiles: false }
/** Photos in folder view, over files given as paths below /Photos. */
async function photos(page: Page, files: string[], opts: FakeOptions = {}, setup?: (gw: FakeGateway) => void) {
  const gw = await start(page, opts, (g) => {
    g.mkdir('nextcloud', '/Photos')
    for (const f of files) {
      const parts = f.split('/')
      for (let i = 1; i < parts.length; i++) g.mkdir('nextcloud', `/Photos/${parts.slice(0, i).join('/')}`)
      g.put('nextcloud', `/Photos/${f}`, `bytes of ${f}`)
    }
    g.photos.push(FOLDER)
    setup?.(g)
  }, '/#/photos')
  await page.getByRole('button', { name: 'Folders' }).click()
  return gw
}
const connected = (g: FakeGateway) => void (g.target = { ...STORAGE })
const selection = (page: Page) => page.getByRole('toolbar', { name: 'Selection' })
const strip = (page: Page) => page.getByRole('region', { name: 'Archive progress' })
const jobs = (gw: FakeGateway) => gw.requests.filter((r) => r.method === 'POST' && r.path === '/api/v1/archive/jobs')
async function archive(page: Page, name: string) {
  await page.getByRole('checkbox', { name: `Select ${name}` }).click()
  await selection(page).getByRole('button', { name: 'Archive' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Archive', exact: true }).click()
}

test.describe('archiving', () => {
  test('archive a folder: confirm, connect, progress, and the files leave Photos', async ({ page }) => {
    const gw = await photos(page, ['Trip/b.png', 'Trip/Sub/c.png', 'Trip/notes.txt', 'a.png'], { jobHold: true })
    await page.getByRole('checkbox', { name: 'Select Trip' }).click()
    await selection(page).getByRole('button', { name: 'Archive' }).click()
    const question = page.getByRole('dialog', { name: 'Archive 2 items?' })
    await expect(question).toContainText("once your server's trash is emptied")
    await expect(question).toContainText('Other files in the folder stay.')
    await question.getByRole('button', { name: 'Cancel' }).click()
    await selection(page).getByRole('button', { name: 'Archive' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Archive', exact: true }).click()

    const form = page.getByRole('dialog', { name: 'Connect your storage' })
    await expect(form).toContainText('Needed to archive 2 items.')
    await expect(form.getByLabel('Access key ID')).toHaveAttribute('autocomplete', 'username')
    await expect(form.getByLabel('Secret access key')).toHaveAttribute('autocomplete', 'current-password')
    await expect(form.getByLabel('Remember on this browser')).not.toBeChecked()
    await expect(form).toContainText('Use a key limited to this bucket.')
    await noAxeViolations(page)
    await form.getByLabel('Endpoint').fill('s3.test')
    await form.getByLabel('Bucket', { exact: true }).fill('my-photos')
    await form.getByLabel('Access key ID').fill('key')
    await form.getByLabel('Secret access key').fill('wrong')
    await form.getByRole('button', { name: 'Connect & archive' }).click()
    await expect(form.getByRole('alert')).toContainText('refused the keys')
    expect(jobs(gw)).toHaveLength(0)
    await form.getByLabel('Secret access key').fill('s3cret')
    await form.getByRole('button', { name: 'Connect & archive' }).click()

    await expect(strip(page)).toContainText('Archiving 0 of 2')
    await expect(strip(page)).toContainText('uploading')
    await expect(strip(page).getByRole('progressbar')).toBeVisible()
    await noAxeViolations(page)
    await expect(page.getByRole('toolbar', { name: 'Selection' })).toHaveCount(0)
    gw.release()
    await expect(strip(page)).toHaveCount(0, { timeout: 10_000 })
    expect(gw.has('nextcloud', '/Photos/Trip/b.png')).toBe(false)
    expect(gw.has('nextcloud', '/Photos/Trip/Sub/c.png')).toBe(false)
    expect(gw.has('nextcloud', '/Photos/Trip/notes.txt')).toBe(true)
    expect(gw.has('nextcloud', '/Photos/a.png')).toBe(true)
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('s3cret')
  })

  test('a file that is archived leaves the listing, and one that failed stays with the reason until closed', async ({ page }) => {
    await photos(page, ['a.png', 'b.png'], { failPaths: { '/Photos/a.png': 'target_error' } }, connected)
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await archive(page, 'b.png')
    await expect(strip(page)).toContainText('1 failed. They are still on your server.', { timeout: 10_000 })
    await expect(page.getByRole('button', { name: 'b.png', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'a.png', exact: true })).toBeVisible()
    await strip(page).getByRole('button', { name: 'Show details' }).click()
    await expect(strip(page)).toContainText('a.png: the storage refused it')
    await noAxeViolations(page)
    await page.waitForTimeout(4500)
    await strip(page).getByRole('button', { name: 'Close' }).click()
    await expect(strip(page)).toHaveCount(0)
  })

  test('cancel stops the work', async ({ page }) => {
    const gw = await photos(page, ['a.png'], { jobHold: true }, connected)
    await archive(page, 'a.png')
    await expect(strip(page)).toContainText('uploading')
    await strip(page).getByRole('button', { name: 'Cancel' }).click()
    await expect(strip(page)).toContainText('Stopped after 0 of 1')
    expect(gw.requests.some((r) => r.method === 'DELETE' && r.path === '/api/v1/archive/jobs/job1')).toBe(true)
    expect(gw.has('nextcloud', '/Photos/a.png')).toBe(true)
  })

  test('nothing to archive says so', async ({ page }) => {
    await photos(page, ['Docs/notes.txt'], {}, connected)
    await page.getByRole('checkbox', { name: 'Select Docs' }).click()
    await selection(page).getByRole('button', { name: 'Archive' }).click()
    await expect(page.getByText('No pictures or videos to archive.')).toBeVisible()
  })

  test('a read-only gateway offers no Archive', async ({ page }) => {
    await photos(page, ['a.png'], { readOnly: true })
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await expect(selection(page)).toBeVisible()
    await expect(selection(page).getByRole('button', { name: 'Archive' })).toHaveCount(0)
  })

  test('a team drive cannot be archived from, and says why', async ({ page }) => {
    await photos(page, ['a.png'], { driveKind: 'project' }, connected)
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await expect(selection(page).getByRole('button', { name: 'Archive' })).toBeDisabled()
    await expect(page.getByText('Only pictures on your own writable drive can be archived.')).toBeVisible()
  })

  test('leaving the page with unsent batches warns', async ({ page }) => {
    await photos(page, Array.from({ length: 600 }, (_, i) => `Many/${i}.png`), { jobHold: true }, connected)
    await archive(page, 'Many')
    await expect(strip(page)).toContainText('of 600')
    await expect(strip(page)).toContainText('uploading')
    const seen: string[] = []
    page.on('dialog', (d) => {
      seen.push(d.type())
      void d.accept()
    })
    await page.reload()
    expect(seen).toEqual(['beforeunload'])
    // after the reload the strip shows the job the gateway still has
    await expect(strip(page)).toContainText('of 500')
  })
})

const OTHER = { endpoint: 'https://other.test', bucket: 'old-photos', prefix: '' }
/** The Archive page over what `setup` puts in it. */
async function archivePage(page: Page, setup: (gw: FakeGateway) => void, opts: FakeOptions = {}) {
  return start(page, opts, setup, '/#/photos/archive')
}
const tile = (page: Page, name: string, label = 'archived') => page.getByRole('button', { name: `${name}, ${label}`, exact: true })
const panel = (page: Page, name: string) => page.getByRole('complementary', { name })
const sent = (gw: FakeGateway, n = 0) => gw.jobs[n]!.items.map(({ id, keepsFile }) => ({ id, keepsFile }))
const confirm = (page: Page, button: string) => page.getByRole('dialog').getByRole('button', { name: button, exact: true }).click()

test.describe('the Archive', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`browse in both views without a connected storage, ${scheme}`, async ({ page }) => {
      await page.addInitScript((s) => localStorage.setItem('theme', JSON.stringify(s)), scheme)
      await archivePage(page, (g) => {
        g.archived('nextcloud', '/Photos/Summer/a.png')
        g.archived('nextcloud', '/Photos/b.png', { onServer: true })
        g.archived('nextcloud', '/clip.mp4')
      })
      await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
      const nav = page.getByRole('navigation', { name: 'Library' })
      await expect(nav.getByRole('link', { name: 'Archive' })).toHaveAttribute('aria-current', 'page')
      await expect(nav.getByRole('link', { name: 'Photos', exact: true })).not.toHaveAttribute('aria-current', 'page')
      await expect(tile(page, 'a.png')).toContainText('archived')
      await expect(tile(page, 'b.png', 'also on your server')).toContainText('also on your server')
      await expect(tile(page, 'clip.mp4', 'video archived')).toContainText('video')
      await noAxeViolations(page)
      await page.getByRole('button', { name: 'Folders' }).click()
      await expect(tile(page, 'a.png')).toHaveCount(0)
      await expect(tile(page, 'clip.mp4', 'video archived')).toBeVisible()
      await page.getByRole('button', { name: /^Photos \d+ items?, folder$/ }).click()
      await expect(tile(page, 'b.png', 'also on your server')).toBeVisible()
      await page.getByRole('button', { name: /^Summer \d+ items?, folder$/ }).click()
      await expect(page.getByRole('navigation', { name: 'Location' })).toContainText(/Archive\s*\/\s*Photos\s*\/\s*Summer/)
      await tile(page, 'a.png').click()
      const info = panel(page, 'a.png')
      for (const text of ['Changed', '/Photos/Summer', 'Nextcloud', 'my-photos', 'only in your storage']) await expect(info).toContainText(text)
      await expect(info.getByRole('button', { name: 'Restore' })).toBeEnabled()
      await noAxeViolations(page)
      await page.keyboard.press('Escape')
      await expect(info).toHaveCount(0)
      await expect(tile(page, 'a.png')).toBeFocused()
    })
  }

  test('an empty archive says so', async ({ page }) => {
    await archivePage(page, () => {})
    await expect(page.getByText('Nothing archived yet.')).toBeVisible()
  })

  test('restore: the file returns and the item stays, marked', async ({ page }) => {
    const gw = await archivePage(page, (g) => {
      connected(g)
      g.archived('nextcloud', '/Photos/a.png')
    })
    await tile(page, 'a.png').click()
    await panel(page, 'a.png').getByRole('button', { name: 'Restore' }).click()
    await expect(tile(page, 'a.png', 'also on your server')).toBeVisible({ timeout: 10_000 })
    await expect(panel(page, 'a.png')).toContainText('Also on your server')
    await expect(panel(page, 'a.png').getByRole('button', { name: 'Restore' })).toBeDisabled()
    await expect(panel(page, 'a.png')).toContainText('It is already on your server.')
    expect(gw.has('nextcloud', '/Photos/a.png')).toBe(true)
  })

  test('restore under another name is reported', async ({ page }) => {
    await archivePage(page, (g) => {
      connected(g)
      g.archived('nextcloud', '/a.png')
      g.put('nextcloud', '/a.png', 'another picture')
    })
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await selection(page).getByRole('button', { name: 'Restore' }).click()
    await expect(strip(page)).toContainText('a.png was restored as a (restored).png', { timeout: 10_000 })
    await tile(page, 'a.png', 'also on your server').click()
    await expect(panel(page, 'a.png')).toContainText('as /a (restored).png')
  })

  test('delete the backup: the file stays', async ({ page }) => {
    const gw = await archivePage(page, (g) => {
      connected(g)
      g.archived('nextcloud', '/a.png', { onServer: true })
    })
    await tile(page, 'a.png', 'also on your server').click()
    await panel(page, 'a.png').getByRole('button', { name: 'Delete from archive' }).click()
    await expect(page.getByRole('dialog', { name: 'Delete the backup of a.png?' })).toContainText('It is removed from your storage. The file on your server stays.')
    await noAxeViolations(page)
    await confirm(page, 'Delete backup')
    await expect(page.getByText('Nothing archived yet.')).toBeVisible({ timeout: 10_000 })
    await expect(panel(page, 'a.png')).toHaveCount(0)
    expect(sent(gw)).toEqual([{ id: 'id1', keepsFile: true }])
    expect(gw.has('nextcloud', '/a.png')).toBe(true)
  })

  test('delete the only copy: a different warning, and Cancel does nothing', async ({ page }) => {
    const gw = await archivePage(page, (g) => {
      connected(g)
      g.archived('nextcloud', '/a.png')
    })
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await selection(page).getByRole('button', { name: 'Delete from archive' }).click()
    await expect(page.getByRole('dialog', { name: 'Delete a.png for good?' })).toContainText('This is the only copy. It cannot be recovered.')
    await confirm(page, 'Cancel')
    expect(gw.jobs).toHaveLength(0)
    await selection(page).getByRole('button', { name: 'Delete from archive' }).click()
    await confirm(page, 'Delete for good')
    await expect(page.getByText('Nothing archived yet.')).toBeVisible({ timeout: 10_000 })
    expect(sent(gw)).toEqual([{ id: 'id1', keepsFile: false }])
  })

  test('delete asks with what is true now', async ({ page }) => {
    const gw = await archivePage(page, (g) => {
      connected(g)
      g.archived('nextcloud', '/a.png', { onServer: true })
      g.archived('nextcloud', '/b.png')
    })
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await page.getByRole('checkbox', { name: 'Select b.png' }).click()
    gw.tree.delete('nextcloud|/a.png') // the file goes, and the other item is deleted, on another device
    gw.archive = gw.archive.filter((i) => i.originalPath !== '/b.png')
    await selection(page).getByRole('button', { name: 'Delete from archive' }).click()
    await expect(page.getByRole('dialog', { name: 'Delete a.png for good?' })).toContainText('only copy')
    await confirm(page, 'Delete for good')
    await expect.poll(() => gw.jobs.length).toBe(1)
    expect(sent(gw)).toEqual([{ id: 'id1', keepsFile: false }])
  })

  test('a file gone between warning and delete: the item stays and the strip says why', async ({ page }) => {
    const gw = await archivePage(page, (g) => {
      connected(g)
      g.archived('nextcloud', '/a.png', { onServer: true })
    })
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await selection(page).getByRole('button', { name: 'Delete from archive' }).click()
    await expect(page.getByRole('dialog')).toContainText('The file on your server stays.')
    gw.tree.delete('nextcloud|/a.png')
    await confirm(page, 'Delete backup')
    await expect(strip(page)).toContainText('1 failed.', { timeout: 10_000 })
    await strip(page).getByRole('button', { name: 'Show details' }).click()
    await expect(strip(page)).toContainText('this is the only copy')
    await expect(tile(page, 'a.png')).toBeVisible()
  })

  test('a selected folder restores and deletes everything under it', async ({ page }) => {
    const gw = await archivePage(page, (g) => {
      connected(g)
      g.archived('nextcloud', '/Photos/a.png')
      g.archived('nextcloud', '/Photos/Sub/b.png', { onServer: true })
      g.archived('nextcloud', '/other.png')
    })
    await page.getByRole('button', { name: 'Folders' }).click()
    await page.getByRole('checkbox', { name: 'Select folder Photos' }).click()
    await expect(selection(page)).toContainText('2 items selected')
    await selection(page).getByRole('button', { name: 'Restore' }).click()
    await expect.poll(() => gw.has('nextcloud', '/Photos/a.png'), { timeout: 10_000 }).toBe(true)
    expect(sent(gw).map((i) => i.id)).toEqual(['id1']) // the one on the server is left alone
    await expect(selection(page)).toHaveCount(0)
    gw.tree.delete('nextcloud|/Photos/a.png')
    await page.getByRole('checkbox', { name: 'Select folder Photos' }).click()
    await selection(page).getByRole('button', { name: 'Delete from archive' }).click()
    await expect(page.getByRole('dialog', { name: 'Delete 2 items?' })).toContainText('1 of 2 are the only copy')
    await confirm(page, 'Delete for good')
    await expect(page.getByRole('button', { name: /^Photos \d+ items?, folder$/ })).toHaveCount(0, { timeout: 10_000 })
    expect(sent(gw, 1)).toEqual([{ id: 'id1', keepsFile: false }, { id: 'id2', keepsFile: true }])
    await expect(tile(page, 'other.png')).toBeVisible()
  })

  test('other storage: connect it first; two storages at once are refused', async ({ page }) => {
    const gw = await archivePage(page, (g) => {
      g.archived('nextcloud', '/a.png')
      g.archived('nextcloud', '/old.png', { target: OTHER })
    })
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await page.getByRole('checkbox', { name: 'Select old.png' }).click()
    await expect(page.getByText('These are kept in different storages. Do one storage at a time.')).toBeVisible()
    for (const name of ['Restore', 'Delete from archive']) await expect(selection(page).getByRole('button', { name })).toBeDisabled()
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await selection(page).getByRole('button', { name: 'Restore' }).click()
    const form = page.getByRole('dialog', { name: 'Connect your storage' })
    await expect(form.getByLabel('Bucket', { exact: true })).toHaveValue('old-photos')
    await expect(form.getByLabel('Endpoint')).toHaveValue('https://other.test')
    await form.getByLabel('Access key ID').fill('keyid-1')
    await form.getByLabel('Secret access key').fill('s3cret')
    await form.getByRole('button', { name: 'Connect & restore' }).click()
    await expect.poll(() => gw.has('nextcloud', '/old.png'), { timeout: 10_000 }).toBe(true)
  })

  test('another storage cannot be connected while work is unfinished', async ({ page }) => {
    const gw = await archivePage(
      page,
      (g) => {
        connected(g)
        g.archived('nextcloud', '/a.png')
        g.archived('nextcloud', '/old.png', { target: OTHER })
      },
      { jobHold: true },
    )
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await selection(page).getByRole('button', { name: 'Restore' }).click()
    await expect(strip(page)).toContainText('Restoring 0 of 1')
    await page.getByRole('checkbox', { name: 'Select old.png' }).click()
    await selection(page).getByRole('button', { name: 'Restore' }).click()
    const form = page.getByRole('dialog', { name: 'Connect your storage' })
    await expect(form).toContainText('Wait for the current work to finish, or cancel it.')
    await expect(form.getByRole('button', { name: 'Connect & restore' })).toBeDisabled()
    expect(gw.puts).toHaveLength(0)
  })

  test('read-only: the archive shows, with no actions', async ({ page }) => {
    await archivePage(page, (g) => void g.archived('nextcloud', '/a.png'), { readOnly: true })
    await expect(tile(page, 'a.png')).toBeVisible()
    await expect(page.getByRole('checkbox')).toHaveCount(0)
    await tile(page, 'a.png').click()
    await expect(panel(page, 'a.png')).toBeVisible()
    await expect(panel(page, 'a.png').getByRole('button', { name: /Restore|Delete/ })).toHaveCount(0)
  })

  test('narrow screen: the panel covers the page and closes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await archivePage(page, (g) => void g.archived('nextcloud', '/a.png'))
    await tile(page, 'a.png').click()
    const box = (await panel(page, 'a.png').boundingBox())!
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 390, 800])
    await noAxeViolations(page)
    await panel(page, 'a.png').getByRole('button', { name: 'Close' }).click()
    await expect(panel(page, 'a.png')).toHaveCount(0)
  })
})

const card = (page: Page) => page.getByRole('region', { name: 'Archive storage' })
async function fillStorage(page: Page, secret = 's3cret') {
  await card(page).getByLabel('Endpoint').fill('s3.test')
  await card(page).getByLabel('Bucket', { exact: true }).fill('my-photos')
  await card(page).getByLabel('Access key ID').fill('keyid-1')
  await card(page).getByLabel('Secret access key').fill(secret)
}
const account = (page: Page) => page.getByRole('button', { name: /Nextcloud, signed in as alice/ })
async function disconnect(page: Page) {
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Disconnect and sign out' }).click()
}
async function signIn(page: Page) {
  await page.getByLabel('User name').fill('alice')
  await page.getByLabel('App password').fill('right')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(account(page)).toBeVisible()
}

test.describe('settings and the session', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`connect, check, remove; the secret is never shown, ${scheme}`, async ({ page }) => {
      await page.addInitScript((s) => localStorage.setItem('theme', JSON.stringify(s)), scheme)
      const gw = await start(page, {}, undefined, '/#/settings')
      await noAxeViolations(page)
      await fillStorage(page)
      await card(page).getByLabel('Remember on this browser').check()
      await card(page).getByRole('button', { name: 'Connect', exact: true }).click()
      await expect(card(page)).toContainText('https://s3.test')
      await expect(card(page)).toContainText('my-photos')
      await expect(card(page).getByLabel('Secret access key')).toHaveCount(0)
      expect(await page.content()).not.toContain('s3cret')
      expect(await card(page).innerText()).not.toContain('keyid-1')
      await card(page).getByRole('button', { name: 'Check' }).click()
      await expect(card(page).getByRole('status')).toContainText('It works.')
      await noAxeViolations(page)
      await card(page).getByRole('button', { name: 'Remove' }).click()
      await expect(page.getByRole('dialog')).toContainText('Nothing in the storage is deleted.')
      await confirm(page, 'Remove')
      await expect(card(page).getByLabel('Secret access key')).toHaveValue('')
      expect(gw.target).toBeNull()
      expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('s3cret')
    })
  }

  for (const remember of [true, false]) {
    test(`after signing out and in, a ${remember ? 'remembered storage reconnects by itself' : 'storage not remembered stays unconnected'}`, async ({ page }) => {
      const gw = await start(page, {}, undefined, '/#/settings')
      await fillStorage(page)
      if (remember) await card(page).getByLabel('Remember on this browser').check()
      await card(page).getByRole('button', { name: 'Connect', exact: true }).click()
      await expect(card(page)).toContainText('https://s3.test')
      await disconnect(page)
      gw.target = null // the gateway forgets it with the session
      await signIn(page)
      await page.getByRole('link', { name: 'Settings' }).click()
      if (remember) {
        await expect(card(page)).toContainText('https://s3.test')
        expect(gw.puts).toHaveLength(2)
      } else {
        await expect(card(page).getByLabel('Secret access key')).toBeVisible()
        expect(gw.puts).toHaveLength(1)
      }
    })
  }

  test('a remembered storage that fails says so and the page keeps working', async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem('odraz.archive.target:nextcloud|personal|alice', JSON.stringify({ endpoint: 's3.test', region: '', bucket: 'b', prefix: '', pathStyle: false, accessKeyId: 'keyid-1', secretAccessKey: 'stale-secret' })),
    )
    await start(page)
    await expect(page.getByText('Your saved storage could not be connected: the target refused the keys')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Location' })).toContainText('Personal')
    expect(await page.evaluate(() => localStorage.getItem('odraz.archive.target:nextcloud|personal|alice'))).toContain('stale-secret')
  })

  test('nothing can be removed or connected before the drives are known, so no saved key is left behind', async ({ page }) => {
    const key = 'odraz.archive.target:nextcloud|personal|alice'
    await page.addInitScript(
      (k) => {
        if (!sessionStorage.getItem('seeded')) localStorage.setItem(k, JSON.stringify({ endpoint: 's3.test', region: '', bucket: 'my-photos', prefix: '', pathStyle: false, accessKeyId: 'keyid-1', secretAccessKey: 's3cret' }))
        sessionStorage.setItem('seeded', '1')
      },
      key,
    )
    const gw = await start(page, { slowDrives: true }, connected, '/#/settings')
    await expect(card(page)).toContainText('Loading…')
    await expect(card(page).getByRole('button')).toHaveCount(0)
    gw.release()
    await card(page).getByRole('button', { name: 'Remove' }).click()
    await confirm(page, 'Remove')
    await expect(card(page).getByLabel('Secret access key')).toBeVisible()
    expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull()
    await page.waitForTimeout(500)
    expect(gw.target).toBeNull()
  })

  test('a saved storage that does not connect can be forgotten', async ({ page }) => {
    const key = 'odraz.archive.target:nextcloud|personal|alice'
    await page.addInitScript(
      (k) => localStorage.setItem(k, JSON.stringify({ endpoint: 's3.test', region: '', bucket: 'b', prefix: '', pathStyle: false, accessKeyId: 'keyid-1', secretAccessKey: 'stale-secret' })),
      key,
    )
    await start(page, {}, undefined, '/#/settings')
    await expect(page.getByText(/Your saved storage could not be connected.*Settings/)).toBeVisible()
    await expect(card(page)).toContainText('A storage is saved on this browser.')
    await card(page).getByRole('button', { name: 'Forget the saved storage' }).click()
    await expect(card(page).getByRole('button', { name: 'Forget the saved storage' })).toHaveCount(0)
    expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull()
    await noAxeViolations(page)
  })

  test('rebuild shows what it did', async ({ page }) => {
    const gw = await start(page, {}, connected, '/#/settings')
    await card(page).getByRole('button', { name: 'Rebuild archive list from storage' }).click()
    await expect(card(page).getByRole('status')).toContainText('2 items rebuilt.', { timeout: 10_000 })
    await expect(card(page)).toContainText('/odraz/k/x/old.jpg: there is no record of it in the target')
    expect(gw.jobs[0]).toMatchObject({ kind: 'rescan', items: [{ acct: 'nextcloud', drive: 'personal' }] })
    await noAxeViolations(page)
  })

  test('disconnecting during work asks first, and the storage cannot be removed', async ({ page }) => {
    const gw = await start(page, { jobHold: true }, connected, '/#/settings')
    await card(page).getByRole('button', { name: 'Rebuild archive list from storage' }).click()
    await expect.poll(() => gw.jobs.length).toBe(1)
    await expect(card(page).getByRole('button', { name: 'Remove' })).toBeDisabled()
    await expect(card(page)).toContainText('Wait for the current work to finish, or cancel it.')
    await disconnect(page)
    await expect(page.getByRole('dialog', { name: 'Stop the work in progress?' })).toContainText('Disconnecting ends archiving, restoring or deleting that has not finished.')
    await confirm(page, 'Cancel')
    await expect(account(page)).toBeVisible()
    expect(gw.requests.some((r) => r.path === '/auth/disconnect')).toBe(false)
    await disconnect(page)
    await confirm(page, 'Disconnect')
    await expect(page.getByLabel('User name')).toBeVisible()
    const after = gw.requests.length
    await page.waitForTimeout(2500)
    expect(gw.requests.slice(after).filter((r) => r.path.startsWith('/api/v1/archive/'))).toEqual([])
    // a new session knows nothing of the old one's jobs
    await signIn(page)
    expect(await page.evaluate(async () => (await (await fetch('/api/v1/archive/jobs')).json()).jobs)).toEqual([])
    await expect.poll(() => gw.requests.slice(after).some((r) => r.method === 'GET' && r.path === '/api/v1/archive/jobs')).toBe(true)
    await page.getByRole('navigation', { name: 'Library' }).getByRole('link', { name: 'Archive' }).click()
    await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
    await expect(strip(page)).toHaveCount(0)
  })

  test('on OpenCloud, whose drive ids are one user each, the storage is remembered for that drive', async ({ page }) => {
    await start(page, { backends: [{ id: 'opencloud', vendor: 'opencloud' }] }, undefined, '/#/settings')
    await fillStorage(page)
    await card(page).getByLabel('Remember on this browser').check()
    await card(page).getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(card(page)).toContainText('https://s3.test')
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('odraz.archive')))).toEqual(['odraz.archive.target:opencloud|alice-home|alice'])
  })

  test('a read-only gateway says the archive can only be looked at', async ({ page }) => {
    await start(page, { readOnly: true }, undefined, '/#/settings')
    await expect(card(page)).toContainText('This gateway is read-only: the archive can be looked at, not changed.')
    await expect(card(page).getByRole('button')).toHaveCount(0)
  })
})

/** What another tab of the same session would send. */
const elsewhere = (page: Page, method: string, url: string, body?: unknown) =>
  page.evaluate(
    async ([m, u, b]) => (await fetch(u!, { method: m!, headers: { 'X-Requested-With': 'odraz' }, body: b ?? undefined })).status,
    [method, url, body === undefined ? null : JSON.stringify(body)],
  )

test.describe('when answers and tabs cross', () => {
  test('going Back from the connect form drops the question', async ({ page }) => {
    await start(page, {}, (g) => void g.archived('nextcloud', '/a.png'), '/#/photos')
    const nav = page.getByRole('navigation', { name: 'Library' })
    await nav.getByRole('link', { name: 'Archive' }).click()
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await selection(page).getByRole('button', { name: 'Restore' }).click()
    const form = page.getByRole('dialog', { name: 'Connect your storage' })
    await expect(form).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(/#\/photos$/)
    await expect(form).toHaveCount(0)
    await nav.getByRole('link', { name: 'Archive' }).click()
    await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
    await expect(form).toHaveCount(0)
  })

  test('a lost answer does not promise that the files stayed', async ({ page }) => {
    await photos(page, ['a.png'], {}, connected)
    await page.route(/\/api\/v1\/archive\/jobs$/, (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()))
    await archive(page, 'a.png')
    await expect(strip(page)).toContainText('1 failed.')
    await expect(strip(page)).not.toContainText('still on your server')
    await strip(page).getByRole('button', { name: 'Show details' }).click()
    await expect(strip(page)).toContainText('a.png: No answer came from the gateway, so this may or may not have been done.')
  })

  test('a busy gateway is waited for', async ({ page }) => {
    const gw = await photos(page, ['a.png', 'b.png'], { jobHold: true }, connected)
    for (let i = 0; i < 4; i++) expect(await elsewhere(page, 'POST', '/api/v1/archive/jobs', { kind: 'archive', items: [{ acct: 'nextcloud', drive: 'personal', path: '/Photos/b.png' }] })).toBe(202)
    await archive(page, 'a.png')
    await expect.poll(() => jobs(gw).length).toBeGreaterThan(5) // refused, and asked again
    expect(gw.jobs).toHaveLength(4)
    await expect(strip(page)).toContainText('Archiving 0 of 1')
    await elsewhere(page, 'DELETE', '/api/v1/archive/jobs/job1')
    await expect.poll(() => gw.jobs.length, { timeout: 10_000 }).toBe(5)
  })

  test('a storage removed in another tab stops the work here', async ({ page }) => {
    await photos(page, ['a.png'], { jobHold: true }, connected)
    await archive(page, 'a.png')
    await expect(strip(page)).toContainText('uploading')
    await elsewhere(page, 'DELETE', '/api/v1/archive/target')
    await expect(strip(page)).toContainText('1 failed. They are still on your server.')
  })

  test('a server disconnected in another tab stops its work, not the other', async ({ page }) => {
    const backends = [{ id: 'nextcloud', vendor: 'nextcloud' as const }, { id: 'opencloud', vendor: 'opencloud' as const }]
    const gw = await archivePage(
      page,
      (g) => {
        connected(g)
        g.connected.add('opencloud')
        g.archived('opencloud', '/a.png')
        g.archived('nextcloud', '/b.png')
      },
      { backends, jobHold: true },
    )
    await page.getByRole('checkbox', { name: 'Select a.png' }).click()
    await page.getByRole('checkbox', { name: 'Select b.png' }).click()
    await selection(page).getByRole('button', { name: 'Restore' }).click()
    await expect.poll(() => gw.jobs.length).toBe(1)
    expect(gw.jobs[0]!.items.map((i) => i.drive).sort()).toEqual(['alice-home', 'personal'])
    await elsewhere(page, 'POST', '/auth/disconnect?backend=opencloud')
    await expect(strip(page)).toContainText('1 failed.')
    gw.release()
    await expect(strip(page)).toContainText('Restored 1 of 2')
    expect([gw.has('nextcloud', '/b.png'), gw.has('opencloud', '/a.png')]).toEqual([true, false])
  })
})
