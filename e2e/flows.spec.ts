import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { FakeGateway, type FakeOptions } from './fakeGateway'

const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')

async function start(page: Page, opts: FakeOptions = {}) {
  const gw = new FakeGateway({ signedIn: true, ...opts })
  await gw.install(page)
  await page.goto('/')
  return gw
}
/** The Name cell of the row called n (a row's other cells repeat the name in their button labels). */
const nameCell = (page: Page, n: string) => page.locator('tbody tr td:nth-child(2)').getByText(n, { exact: true })
const names = (page: Page) => page.locator('tbody tr td:nth-child(2)').allInnerTexts().then((a) => a.map((s) => s.trim()))
async function noAxeViolations(page: Page) {
  await page.evaluate(axeSource)
  const v = await page.evaluate(async () => (await (window as unknown as { axe: { run: (d: Document) => Promise<{ violations: { id: string; help: string }[] }> } }).axe.run(document)).violations.map((x) => `${x.id}: ${x.help}`))
  expect(v, 'accessibility violations').toEqual([])
}

test.describe('signing in', () => {
  test('a wrong password is refused clearly, the right one opens Personal', async ({ page }) => {
    const gw = await start(page, { signedIn: false })
    await expect(page.getByRole('heading', { name: 'Files' })).toBeVisible()
    await page.getByLabel('User name').fill('alice')
    await page.getByLabel('App password').fill('wrong')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toContainText('did not accept that user name and app password')
    await page.getByLabel('App password').fill('right')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('navigation', { name: 'Location' })).toContainText('Personal')
    await expect(nameCell(page, 'Documents')).toBeVisible()
    expect(gw.requests.filter((r) => r.method === 'POST').every((r) => r.csrf === 'odraz'), 'every POST carries the CSRF header').toBe(true)
  })

  test('disconnecting the only server returns to the sign-in', async ({ page }) => {
    await start(page)
    await page.getByRole('button', { name: /Nextcloud, signed in as alice/ }).click()
    await page.getByRole('menuitem', { name: 'Disconnect and sign out' }).click()
    await expect(page.getByLabel('User name')).toBeVisible()
  })
})

test.describe('browsing', () => {
  test('lists files, hides dot-folders until asked, opens folders with breadcrumbs', async ({ page }) => {
    await start(page)
    await expect(nameCell(page, 'Documents')).toBeVisible()
    expect(await names(page)).toEqual(['Documents', 'Welcome.md'])
    await expect(page.getByText('1 hidden')).toBeVisible()
    await page.getByRole('button', { name: 'Show' }).click()
    expect(await names(page)).toContain('.odraz')
    await nameCell(page, 'Documents').click()
    await expect(page).toHaveURL(/#\/drive\/f/)
    await expect(page.getByRole('navigation', { name: 'Location' })).toContainText(/Personal\s*\/\s*alice\s*\/\s*Documents/)
    expect(await names(page)).toEqual(['report.txt'])
    await page.getByRole('navigation', { name: 'Location' }).getByRole('link', { name: 'Personal' }).click()
    await expect(page).toHaveURL(/#\/drive\/personal/)
  })

  test('the side panel shows the Drives group and a plain Photos item', async ({ page }) => {
    await start(page)
    const nav = page.getByRole('navigation', { name: 'Library' })
    await expect(nav.getByRole('link', { name: /Personal/ })).toHaveAttribute('aria-current', 'page')
    await expect(nav.getByRole('link', { name: 'Photos' })).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Nextcloud storage used' })).toBeVisible()
  })

  test('shift-click selects a range and Escape clears it', async ({ page }) => {
    await start(page, { files: { 'nextcloud/a.md': '1', 'nextcloud/b.md': '2', 'nextcloud/c.md': '3' } })
    await page.getByRole('checkbox', { name: 'Select a.md' }).click()
    await page.getByRole('checkbox', { name: 'Select c.md' }).click({ modifiers: ['Shift'] })
    await expect(page.getByRole('toolbar', { name: 'Selection' })).toContainText('3 selected')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('toolbar', { name: 'Selection' })).toHaveCount(0)
  })
})

test.describe('file operations', () => {
  test('new folder, rename, delete (with a confirmation)', async ({ page }) => {
    const gw = await start(page)
    await page.getByRole('button', { name: 'New' }).click()
    await page.getByRole('menuitem', { name: 'New folder' }).click()
    await page.getByLabel('Folder name').fill('Projects')
    await page.getByRole('button', { name: 'Create' }).click()
    await expect(nameCell(page, 'Projects')).toBeVisible()
    expect(gw.has('nextcloud', '/Projects')).toBe(true)

    await page.getByRole('button', { name: 'Rename Projects' }).click()
    await page.getByLabel('New name').fill('Archive')
    await page.getByRole('button', { name: 'Rename', exact: true }).click()
    await expect(nameCell(page, 'Archive')).toBeVisible()
    expect(gw.has('nextcloud', '/Projects')).toBe(false)

    await page.getByRole('button', { name: 'Delete Archive' }).click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    expect(gw.has('nextcloud', '/Archive')).toBe(true)
    await page.getByRole('button', { name: 'Delete Archive' }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(nameCell(page, 'Archive')).toHaveCount(0)
    expect(gw.has('nextcloud', '/Archive')).toBe(false)
  })

  test('renaming onto an existing name says so and changes nothing', async ({ page }) => {
    const gw = await start(page, { files: { 'nextcloud/a.md': '1', 'nextcloud/b.md': '2' } })
    await page.getByRole('button', { name: 'Rename b.md' }).click()
    await page.getByLabel('New name').fill('a.md')
    await page.getByRole('button', { name: 'Rename', exact: true }).click()
    await expect(page.getByText('“a.md” already exists here.')).toBeVisible()
    expect(gw.has('nextcloud', '/b.md')).toBe(true)
  })

  test('upload asks before replacing a file that exists', async ({ page }) => {
    const gw = await start(page, { files: { 'nextcloud/a.md': 'old' } })
    const upload = async (content: string) => page.locator('input[type=file]').setInputFiles({ name: 'a.md', mimeType: 'text/markdown', buffer: Buffer.from(content) })
    await upload('new')
    await expect(page.getByRole('dialog', { name: 'Replace file?' })).toContainText('already exists')
    await page.getByRole('button', { name: 'Cancel' }).click()
    expect(gw.tree.get('nextcloud|/a.md')!.body).toBe('old')
    await upload('new')
    await page.getByRole('button', { name: 'Replace' }).click()
    await expect(page.getByText('Uploaded 1 file')).toBeVisible()
    expect(gw.tree.get('nextcloud|/a.md')!.body).toBe('new')
  })

  test('move through the folder picker, which opens where you are', async ({ page }) => {
    const gw = await start(page)
    await page.getByRole('button', { name: 'Move Welcome.md' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('navigation', { name: 'Destination' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Documents' }).click()
    await dialog.getByRole('button', { name: 'Move to Documents' }).click()
    await expect(page.getByText('Moved 1 item')).toBeVisible()
    expect(gw.has('nextcloud', '/Documents/Welcome.md')).toBe(true)
    expect(gw.has('nextcloud', '/Welcome.md')).toBe(false)
  })

  test('a folder cannot be moved into itself', async ({ page }) => {
    const gw = await start(page)
    await page.getByRole('button', { name: 'Move Documents' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Documents' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^Move to Documents/ }).click()
    await expect(page.getByText(/cannot go inside itself/)).toBeVisible()
    expect(gw.has('nextcloud', '/Documents/Documents')).toBe(false)
  })
})

test.describe('a read-only gateway', () => {
  test('nothing offers a change, copy included, because there is nowhere to copy to', async ({ page }) => {
    await start(page, { readOnly: true })
    await expect(nameCell(page, 'Documents')).toBeVisible()
    for (const label of ['Rename Documents', 'Move Documents', 'Copy Documents', 'Delete Documents']) await expect(page.getByRole('button', { name: label })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'New' })).toBeDisabled()
    await page.getByRole('checkbox', { name: 'Select Documents' }).click()
    for (const label of ['Move', 'Copy', 'Delete']) await expect(page.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name: label })).toBeDisabled()
  })
})

test.describe('document editor', () => {
  test('no editor configured: no Edit action', async ({ page }) => {
    await start(page, { editor: false, files: { 'nextcloud/letter.docx': 'x' } })
    await expect(nameCell(page, 'letter.docx')).toBeVisible()
    await expect(page.getByRole('button', { name: /Edit letter.docx/ })).toHaveCount(0)
  })
  test('editor configured: Edit appears for documents only', async ({ page }) => {
    await start(page, { editor: true, files: { 'nextcloud/letter.docx': 'x', 'nextcloud/photo.png': 'x', 'nextcloud/old.pdf': 'x' } })
    await expect(page.getByRole('button', { name: 'Edit letter.docx' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open in editor old.pdf' })).toBeVisible()
    await expect(page.getByRole('button', { name: /Edit photo.png|Open in editor photo.png/ })).toHaveCount(0)
  })
})

test.describe('photos', () => {
  test('with no folder chosen it asks for one', async ({ page }) => {
    await start(page)
    await page.getByRole('link', { name: 'Photos' }).click()
    await expect(page.getByRole('heading', { name: 'Choose your photos folder' })).toBeVisible()
  })
})

test.describe('themes and layout', () => {
  test('the theme switch flips dark and light and is remembered after a reload', async ({ page }) => {
    await start(page)
    const html = page.locator('html')
    await page.getByRole('button', { name: /Switch to (dark|light) theme/ }).click()
    const first = await html.getAttribute('data-theme')
    expect(['dark', 'light']).toContain(first)
    await page.reload()
    await expect(html).toHaveAttribute('data-theme', first!)
  })

  test('on a narrow screen the side panel is a drawer behind the menu button', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await start(page)
    await expect(page.locator('#side-panel')).toBeHidden()
    await page.getByRole('button', { name: 'Menu' }).click()
    await expect(page.locator('#side-panel')).toBeVisible()
    await page.getByRole('link', { name: /Teams/ }).click()
    await expect(page.locator('#side-panel')).toBeHidden()
  })
})

test.describe('accessibility (axe-core)', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`no violations on the main screens, ${scheme}`, async ({ page }) => {
      await page.addInitScript((s) => localStorage.setItem('theme', JSON.stringify(s)), scheme)
      await start(page, { editor: true, files: { 'nextcloud/letter.docx': 'x' } })
      await expect(nameCell(page, 'Documents')).toBeVisible()
      await noAxeViolations(page)
      await page.getByRole('button', { name: 'Move Welcome.md' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await noAxeViolations(page)
      await page.keyboard.press('Escape')
      await page.getByRole('link', { name: 'Photos' }).click()
      await expect(page.getByRole('heading', { name: 'Choose your photos folder' })).toBeVisible()
      await noAxeViolations(page)
      await page.getByRole('link', { name: 'Settings' }).click()
      await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
      await noAxeViolations(page)
    })
  }
})
