import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { FakeGateway, type FakeOptions } from './fakeGateway'

const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')

/** The app over a fake gateway. `setup` prepares the gateway before the page loads. */
export async function start(page: Page, opts: FakeOptions = {}, setup?: (gw: FakeGateway) => void, url = '/') {
  const gw = new FakeGateway({ signedIn: true, ...opts })
  setup?.(gw)
  await gw.install(page)
  await page.goto(url)
  return gw
}

export async function noAxeViolations(page: Page) {
  await page.evaluate(axeSource)
  const v = await page.evaluate(async () => (await (window as unknown as { axe: { run: (d: Document) => Promise<{ violations: { id: string; help: string }[] }> } }).axe.run(document)).violations.map((x) => `${x.id}: ${x.help}`))
  expect(v, 'accessibility violations').toEqual([])
}
