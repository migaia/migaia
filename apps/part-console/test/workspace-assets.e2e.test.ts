/**
 * Live Chromium flow of a workspace's own materials and presets. Inside a workspace the navigation
 * opens the workspace's presets page and its materials page, both under the workspace's route; a
 * preset saved there shows in that workspace and never in the organization's preset list.
 */
import type { BrowserContext } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  openContext,
  signUp,
  startStack,
  watchProblems,
  type IStack
} from './acceptance/harness.ts'
import { tConsole, type IConsoleMessageKey } from '../metadata/messages/console.ts'

/** Wait used by every poll: long enough for a loaded machine, short enough to fail fast. */
const POLL = { timeout: 10_000 } as const

/** Stack shared by the case. */
let stack: IStack

/** Browser contexts opened by the case, closed after the run. */
const contexts: BrowserContext[] = []

beforeAll(async () => {
  stack = await startStack()
}, 120_000)

afterAll(async () => {
  for (const context of contexts.splice(0)) await context.close().catch(() => undefined)
  await stack?.stop()
})

/** English console text of `key`, the language the case runs in. */
function en(key: IConsoleMessageKey): string {
  return tConsole('en', key)
}

describe('workspace materials and presets', () => {
  it('keeps presets and materials under the workspace route', async () => {
    /** Fresh English context. */
    const context = await openContext(stack, { locale: 'en', theme: 'light' })
    contexts.push(context)
    /** Browser page. */
    const page = await context.newPage()
    /** Page errors collected during the case. */
    const problems = watchProblems(page)
    /** Signed-up user. */
    const user = await signUp(page, stack.consoleUrl, 'ws-assets')
    /** Workspace path. */
    const wsPath = await createWorkspace(page, 'Asset Space')
    /** Page links of the open scope in the top bar. */
    const nav = page.locator('[data-console-region="nav"]')

    // The workspace navigation opens the workspace's own presets page.
    await nav.getByRole('link', { name: en('nav.presets'), exact: true }).click()
    await expect.poll(() => new URL(page.url()).pathname, POLL).toBe(`${wsPath}/presets`)
    await page.locator('[data-testid="console-presets-view"]').waitFor({ state: 'visible' })
    await page
      .getByRole('button', { name: en('preset.createBtn') })
      .first()
      .click()
    await page.locator('[role="dialog"]').waitFor({ state: 'visible' })
    await page.locator('[data-field-id="preset-name"]').fill('Shop Brand')
    await page.locator('[data-field-id="preset-id"]').fill('shop-brand')
    await page
      .locator('[role="dialog"]')
      .getByRole('button', { name: en('preset.createBtn') })
      .click()
    await page.locator('[role="dialog"]').waitFor({ state: 'hidden' })
    /** Presets page of the workspace. */
    const view = page.locator('[data-testid="console-presets-view"]')
    await expect.poll(() => view.innerText(), POLL).toContain('Shop Brand')

    // The organization's preset list does not show the workspace's preset.
    await page.goto(`${stack.consoleUrl}/t/${user.orgId}/presets`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="console-presets-view"]').waitFor({ state: 'visible' })
    expect(await view.innerText()).not.toContain('Shop Brand')

    // The workspace's materials page lists its domains in the sidebar.
    await page.goto(`${stack.consoleUrl}${wsPath}`, { waitUntil: 'networkidle' })
    await nav.getByRole('link', { name: en('nav.materials'), exact: true }).click()
    /** Sidebar of the materials page. */
    const rail = page.locator('[data-testid="shell-rail"]')
    await rail.getByRole('button', { name: new RegExp(en('gov.domainThemePreset')) }).click()
    /** Kinds the expanded domain lists. */
    const kinds = rail.locator('[data-slot="nav-item"][data-depth="1"]')
    // A kind keeps the workspace's materials page.
    await kinds
      .filter({ hasNotText: en('gov.kind.preset') })
      .first()
      .click()
    await expect.poll(() => new URL(page.url()).pathname, POLL).toBe(`${wsPath}/governance`)
    await page.locator('[data-testid="console-governance-view"]').waitFor({ state: 'visible' })
    // Presets have one home: their row leads to the presets page.
    await kinds.filter({ hasText: en('gov.kind.preset') }).click()
    await expect.poll(() => new URL(page.url()).pathname, POLL).toBe(`${wsPath}/presets`)
    await page.getByText('Shop Brand').first().waitFor({ state: 'visible' })
    expect(problems.pageErrors).toEqual([])
  }, 180_000)
})
