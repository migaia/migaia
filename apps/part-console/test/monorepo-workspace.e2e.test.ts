/**
 * A workspace can be created as a monorepo root, through the visible UI. Turning the monorepo
 * switch on in the new-workspace dialog adds the npm scope and two guided steps (toolchain, then
 * repository and private settings); the service then renders the root files from those settings.
 * The workspace home shows the scope and the root files, and a project created there is a package:
 * its wizard skips the toolchain and repository steps, its name carries the workspace scope, and
 * its package.json leaves the package manager and repository to the root.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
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

/** Opens a fresh English browser page in its own context. */
async function freshPage(): Promise<Page> {
  /** New context, closed after the run. */
  const context = await openContext(stack, { locale: 'en', theme: 'light' })
  contexts.push(context)
  return context.newPage()
}

/** JSON body of a console API path, read with the page's session. */
async function readJson(page: Page, path: string): Promise<Record<string, unknown>> {
  return page.evaluate(
    async (url) => (await (await fetch(url, { credentials: 'include' })).json()) as never,
    path
  )
}

/** Text of file `path` in project `base` (an API project path), read through the tree. */
async function projectFile(page: Page, base: string, path: string): Promise<string> {
  return page.evaluate(
    async ({ base: root, path: file }) => {
      /** Tree listing. */
      const tree = (await (await fetch(`${root}/tree`, { credentials: 'include' })).json()) as {
        readonly files: readonly { readonly path: string; readonly hash: string }[]
      }
      /** Listed file. */
      const found = tree.files.find((entry) => entry.path === file)
      if (found === undefined) return ''
      return (await fetch(`${root}/tree/blobs/${encodeURIComponent(found.hash)}`)).text()
    },
    { base, path }
  )
}

describe('monorepo workspace', () => {
  it('creates a monorepo root with guided settings and makes its projects packages', async () => {
    /** Browser page of the signed-up owner. */
    const page = await freshPage()
    /** Page errors collected during the case. */
    const problems = watchProblems(page)
    /** Owner of a fresh organization. */
    const user = await signUp(page, stack.consoleUrl, 'mono')

    // Without the switch the dialog stays one step and its button creates.
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    /** The open workspace dialog. */
    const dialog = page.locator('[data-testid="create-workspace-dialog"]')
    await page.locator('[data-field-id="create-ws-name"]').fill('Acme Mono')
    expect(await dialog.locator('[data-testid="ws-step-2-btn"]').count()).toBe(0)
    expect(await dialog.locator('[data-field-id="create-ws-scope"]').count()).toBe(0)

    // The switch adds the scope and the two guided steps.
    await dialog.getByRole('switch', { name: 'Monorepo' }).click()
    await dialog.locator('[data-field-id="create-ws-scope"]').fill('acme')
    for (const n of [1, 2, 3])
      expect(await dialog.locator(`[data-testid="ws-step-${n}-btn"]`).count()).toBe(1)
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()

    // Step 2: the toolchain every package shares.
    await page.locator('[data-testid="ws-step-2-pane"]').waitFor({ state: 'visible' })
    expect(await dialog.locator('[data-testid="tool-pm-npm"]').count()).toBe(0)
    await dialog.locator('[data-testid="tool-pm-bun"]').click()
    await dialog.locator('[data-testid="tool-check-bun"]').click()
    expect(
      await dialog.locator('[data-testid="tool-check-bun"]').getAttribute('aria-checked')
    ).toBe('true')
    await page.locator('[data-testid="ws-next-btn"]').click()

    // Step 3: repository and a private registry, then create.
    await page.locator('[data-testid="ws-step-3-pane"]').waitFor({ state: 'visible' })
    await dialog.locator('[data-field-id="create-proj-repo"]').fill('https://git.example/acme.git')
    await dialog.getByRole('button', { name: en('wizard.addRegistry') }).click()
    await dialog
      .getByRole('textbox', { name: `${en('project.registryUrlLabel')} 1` })
      .fill('https://npm.acme.dev/')
    await page.locator('[data-testid="ws-create-btn"]').click()
    await page.waitForURL((url) => url.pathname === `/t/${user.orgId}/w/acme-mono`, {
      timeout: 15_000
    })
    await page.waitForLoadState('networkidle')

    // The service renders the root from the settings.
    /** Monorepo root as the service reports it. */
    const root = (await readJson(page, `/api/t/${user.orgId}/w/acme-mono/monorepo`)) as {
      readonly monorepo: { readonly scope: string } | null
      readonly files: readonly { readonly path: string; readonly text: string }[]
    }
    expect(root.monorepo?.scope).toBe('acme')
    /** Root package.json. */
    const rootPkg = JSON.parse(
      root.files.find((file) => file.path === 'package.json')?.text ?? '{}'
    ) as Record<string, unknown>
    expect(rootPkg.name).toBe('@acme/monorepo')
    expect(String(rootPkg.packageManager)).toMatch(/^bun@/)
    expect(rootPkg.repository).toEqual({ type: 'git', url: 'https://git.example/acme.git' })
    expect(root.files.find((file) => file.path === 'bunfig.toml')?.text).toContain(
      'registry = "https://npm.acme.dev/"'
    )

    // The workspace home shows the scope, the manager and the root files.
    await expect
      .poll(() => page.locator('[data-testid="workspace-monorepo-badge"]').innerText(), POLL)
      .toBe('@acme · bun')
    await expect
      .poll(() => page.locator('[data-testid="workspace-monorepo-files"]').innerText(), POLL)
      .toContain('package.json')

    // A project here is a package: three steps, no scope field, the workspace scope in its name.
    await page.locator('[data-testid="workspace-create-project-btn"]').click()
    /** The open project wizard. */
    const wizard = page.locator('[data-testid="create-project-dialog"]')
    await wizard.locator('[data-testid="wizard-step-1-pane"]').waitFor({ state: 'visible' })
    expect(await wizard.locator('[data-testid="wizard-step-4-btn"]').count()).toBe(0)
    expect(await wizard.locator('[data-field-id="create-proj-scope"]').count()).toBe(0)
    await wizard.locator('[data-field-id="create-proj-name"]').fill('Orders')
    await expect
      .poll(() => wizard.locator('[data-testid="create-proj-package-name"]').innerText(), POLL)
      .toContain('@acme/orders')
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-step-2-pane"]').waitFor({ state: 'visible' })
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    await page.waitForURL((url) => url.pathname === `/t/${user.orgId}/w/acme-mono/p/orders`, {
      timeout: 15_000
    })

    /** The package's own package.json. */
    const pkg = JSON.parse(
      await projectFile(page, `/api/t/${user.orgId}/w/acme-mono/p/orders`, 'package.json')
    ) as Record<string, unknown>
    expect(pkg.name).toBe('@acme/orders')
    expect(pkg).not.toHaveProperty('packageManager')
    expect(pkg.repository).toEqual({
      type: 'git',
      url: 'https://git.example/acme.git',
      directory: 'packages/orders'
    })
    expect(problems.pageErrors).toEqual([])
  }, 180_000)
})
