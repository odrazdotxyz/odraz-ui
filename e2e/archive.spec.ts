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
