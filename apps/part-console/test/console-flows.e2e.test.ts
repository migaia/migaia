/**
 * Live Chromium flows of the 天枢 console that unit tests pin only at effect level: dialog field
 * errors that clear while typing, a project whose starter files fail, a link-folder code the
 * service refuses, the account page (name, email, password, sessions, personal tokens), JSON
 * materials edited by choosing, a release a policy holds back until another admin approves, the
 * shared confirm dialog (promote, rollback, delete a material, remove a member) and member invites.
 * Every step goes through the visible UI; server failures are injected with `page.route` and
 * removed again.
 */
import type { BrowserContext, Locator, Page, Request, Route } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  openContext,
  signUp,
  startStack,
  watchProblems,
  type IStack,
  type IUser
} from './acceptance/harness.ts'
import { tConsole, type IConsoleMessageKey } from '../metadata/messages/console.ts'

/** Wait used by every poll: long enough for a loaded machine, short enough to fail fast. */
const POLL = { timeout: 10_000 } as const

/** Stack shared by every case; each case signs up its own user in its own browser context. */
let stack: IStack

/** Browser contexts opened by the cases, closed after the run. */
const contexts: BrowserContext[] = []

beforeAll(async () => {
  stack = await startStack()
}, 120_000)

afterAll(async () => {
  for (const context of contexts.splice(0)) await context.close().catch(() => undefined)
  await stack?.stop()
})

/** English console text of `key`, the language every case runs in. */
function en(key: IConsoleMessageKey): string {
  return tConsole('en', key)
}

/** Opens a fresh English browser page in its own context (own cookies, own session). */
async function freshPage(): Promise<Page> {
  /** New context, closed after the run. */
  const context = await openContext(stack, { locale: 'en', theme: 'light' })
  contexts.push(context)
  return context.newPage()
}

/** Text of the toast stack (success messages). */
async function toastText(page: Page): Promise<string> {
  return (await page.locator('[data-testid="console-toast-root"]').innerText()).trim()
}

/** Text of the page error banner, empty when none shows. */
async function bannerText(page: Page): Promise<string> {
  /** Page-level error alert. */
  const banner = page.locator('[data-testid="console-error"]')
  return (await banner.count()) === 0 ? '' : (await banner.first().innerText()).trim()
}

/** Inline error under the form field `fieldId`, as the field part renders it. */
function fieldError(page: Page, fieldId: string): Locator {
  return page.locator(`[id="${fieldId}-error"]`)
}

/** The innermost element holding visible text `text` and an element with test id `testId`. */
function rowWith(page: Page, text: string, testId: string): Locator {
  return page
    .locator('div', { has: page.getByText(text, { exact: false }) })
    .filter({ has: page.locator(`[data-testid="${testId}"]`) })
    .last()
}

/** Same-origin JSON request from inside the signed-in page. */
async function apiJson<T>(
  page: Page,
  path: string,
  method: 'GET' | 'POST' | 'PUT',
  body?: Readonly<Record<string, unknown>>
): Promise<{ readonly status: number; readonly data: T }> {
  return page.evaluate(
    async (req) => {
      const res = await fetch(req.path, {
        method: req.method,
        headers: { 'content-type': 'application/json' },
        ...(req.body === undefined ? {} : { body: JSON.stringify(req.body) })
      })
      return { status: res.status, data: (await res.json()) as T }
    },
    { path, method, body }
  )
}

/** Mails of the development outbox sent to `to`, newest first. */
async function outboxFor(
  page: Page,
  to: string
): Promise<readonly { readonly link?: string; readonly subject: string }[]> {
  /** Outbox answer. */
  const res = await apiJson<{
    readonly output?: { readonly items?: readonly { readonly link?: string; subject: string }[] }
  }>(page, '/api/cmd/dev.outbox', 'POST', { input: { to } })
  return res.data.output?.items ?? []
}

/** Answers every request matching `pattern` with HTTP `status` and service code `code`. */
async function failRoute(page: Page, pattern: string, status: number, code: string): Promise<void> {
  await page.route(pattern, (route: Route) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code, message: `injected ${code}` } })
    })
  )
}

/** Records the URLs of every non-GET request a page sends. */
class RequestLog {
  /** URLs seen, in send order. */
  readonly #urls: string[] = []

  /** Starts recording on `page`. */
  constructor(page: Page) {
    page.on('request', (req: Request) => this.#record(req))
  }

  /** Keeps one request's URL when it can change something. */
  #record(req: Request): void {
    if (req.method() !== 'GET') this.#urls.push(req.url())
  }

  /** How many recorded URLs contain `part`. */
  count(part: string): number {
    return this.#urls.filter((url) => url.includes(part)).length
  }
}

/** Signs in through the login page; resolves once the console left the login page. */
async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto(`${stack.consoleUrl}/login`, { waitUntil: 'networkidle' })
  await page.locator('[data-field-id="login-email"]').fill(email)
  await page.locator('[data-field-id="login-password"]').fill(password)
  await page.locator('[data-field-id="login-password"]').press('Enter')
  await page.waitForURL((u) => u.pathname === '/select-tenant' || u.pathname.startsWith('/t/'), {
    timeout: 20_000
  })
}

/** Opens the confirm dialog with `open`, then cancels it; resolves once the dialog is gone. */
async function openAndCancel(page: Page, open: Locator): Promise<void> {
  await open.click()
  await page.locator('[data-testid="confirm-action-cancel"]').waitFor({ state: 'visible' })
  await page.locator('[data-testid="confirm-action-cancel"]').click()
  await page.locator('[data-testid="confirm-action-submit"]').waitFor({ state: 'hidden' })
}

/** Opens the confirm dialog with `open` and confirms it. */
async function openAndConfirm(page: Page, open: Locator): Promise<void> {
  await open.click()
  await page.locator('[data-testid="confirm-action-submit"]').waitFor({ state: 'visible' })
  await page.locator('[data-testid="confirm-action-submit"]').click()
}

/** Creates project `id` titled `title` through the workspace page's three-step wizard. */
async function createProject(page: Page, wsPath: string, title: string, id: string): Promise<void> {
  await page.goto(`${stack.consoleUrl}${wsPath}`, { waitUntil: 'networkidle' })
  await page.locator('[data-testid="workspace-create-project-btn"]').click()
  await page.locator('[data-field-id="create-proj-name"]').fill(title)
  await page.locator('[data-field-id="create-proj-slug"]').fill(id)
  await page.locator('[data-testid="wizard-next-btn"]').click()
  await page.locator('[data-testid="wizard-next-btn"]').click()
  await page.locator('[data-testid="wizard-next-btn"]').click()
  await page.locator('[data-testid="wizard-next-btn"]').click()
  await page.locator('[data-testid="create-project-submit-btn"]').click()
}

/** Prod and staging build ids of a project's delivery state. */
type IEnvState = { readonly staging: string; readonly prod: string }

/** Reads the environment pointers of the project at `projectPath` (a console path). */
async function envState(page: Page, projectPath: string): Promise<IEnvState> {
  /** Delivery state. */
  const res = await apiJson<{
    readonly envs?: {
      readonly staging?: { readonly buildId?: string }
      readonly prod?: { readonly buildId?: string }
    }
  }>(page, `/api${projectPath}/builds`, 'GET')
  return {
    staging: res.data.envs?.staging?.buildId ?? '',
    prod: res.data.envs?.prod?.buildId ?? ''
  }
}

/** Writes one version of a buildable part to the project tree; returns the new revision. */
async function pushVersion(page: Page, projectPath: string, version: string): Promise<number> {
  /** Current tree revision. */
  const tree = await apiJson<{ readonly rev?: number }>(page, `/api${projectPath}/tree`, 'GET')
  /** Push answer. */
  const pushed = await apiJson<{ readonly rev?: number }>(page, `/api${projectPath}/tree`, 'PUT', {
    base: tree.data.rev ?? 1,
    changes: [
      {
        path: 'parts/order-card.tsx',
        content: `import { definePart } from '@migaia/part-host'\nexport function OrderCard() { return <div>${version}</div> }\nexport default definePart({ component: 'OrderCard', props: {} })\n`
      },
      {
        path: 'pages/home.json',
        content: JSON.stringify({
          id: 'home',
          route: '/',
          title: 'Home',
          root: { id: 'home-root', part: 'order-card' }
        })
      }
    ]
  })
  expect(pushed.status).toBe(200)
  return pushed.data.rev ?? 0
}

/** Builds the project from the builds page and waits until staging points at a new build. */
async function buildToStaging(page: Page, projectPath: string): Promise<string> {
  /** Staging build before this build. */
  const before = (await envState(page, projectPath)).staging
  await page.locator('[data-testid="builds-trigger-btn"]').click()
  await expect
    .poll(async () => (await envState(page, projectPath)).staging, { timeout: 30_000 })
    .not.toBe(before)
  await page.reload({ waitUntil: 'networkidle' })
  return (await envState(page, projectPath)).staging
}

/** Opens the Material Center on the Policy kind of the Contract & i18n domain from its sidebar. */
async function openPolicies(page: Page, user: IUser): Promise<void> {
  await page.goto(`${stack.consoleUrl}/t/${user.orgId}/governance`, { waitUntil: 'networkidle' })
  await page
    .getByRole('button', { name: new RegExp(en('gov.domainContractI18n').replace('&', '\\&')) })
    .first()
    .click()
  await page
    .locator('[data-console-region="rail"]')
    .getByRole('link', { name: en('gov.kind.policy'), exact: true })
    .click()
  await page.waitForURL((u) => u.pathname.endsWith('/governance'))
}

/** Choice `name` of the open policy form. */
function choice(page: Page, name: RegExp): Locator {
  return page.locator('[role="dialog"]').getByRole('checkbox', { name })
}

/** Switches the open material editor to tab `label`. */
async function editorTab(page: Page, label: string): Promise<void> {
  await page.locator('[role="dialog"]').getByText(label, { exact: true }).first().click()
}

/** Parsed draft source shown in the editor's Source tab (switches there and back). */
async function draftSource(page: Page): Promise<Record<string, unknown>> {
  await editorTab(page, en('gov.tabSource'))
  /** Source text. */
  const text = await page.locator('[data-field-id="gov-draft-spec"]').inputValue()
  await editorTab(page, en('gov.tabStructured'))
  return JSON.parse(text) as Record<string, unknown>
}

describe('console flows driven through the real UI', () => {
  it('clears a dialog refusal and dialog field errors while the user types', async () => {
    /** Browser page of the signed-up user. */
    const page = await freshPage()
    /** Page errors collected during the case. */
    const problems = watchProblems(page)
    /** Signed-up owner of a fresh organization. */
    const user = await signUp(page, stack.consoleUrl, 'cf-fields')
    await createWorkspace(page, 'Dup Space')
    await page.goto(`${stack.consoleUrl}/t/${user.orgId}`, { waitUntil: 'networkidle' })

    // Same title, same derived id: the service refuses and the dialog says why.
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.locator('[data-field-id="create-ws-name"]').fill('Dup Space')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    /** The new-workspace page. */
    const createPage = page.locator('[data-testid="create-workspace-page"]')
    await expect
      .poll(() => createPage.innerText(), POLL)
      .toContain(en('err.workspaceExists').slice(0, 20))
    expect(new URL(page.url()).pathname).toBe(`/t/${user.orgId}/new`)
    await page.locator('[data-field-id="create-ws-name"]').pressSequentially('2')
    await expect
      .poll(() => createPage.innerText(), POLL)
      .not.toContain(en('err.workspaceExists').slice(0, 20))

    // Preset dialog: both field errors show under their fields and clear on typing.
    await page.goto(`${stack.consoleUrl}/t/${user.orgId}/presets`, { waitUntil: 'networkidle' })
    await page
      .getByRole('button', { name: en('preset.createBtn') })
      .first()
      .click()
    await page.locator('[role="dialog"]').waitFor({ state: 'visible' })
    await page.locator('[data-field-id="preset-id"]').fill('Bad Id!')
    await page
      .locator('[role="dialog"]')
      .getByRole('button', { name: en('preset.createBtn') })
      .click()
    await expect.poll(() => fieldError(page, 'preset-name').count(), POLL).toBe(1)
    await expect.poll(() => fieldError(page, 'preset-id').count(), POLL).toBe(1)
    await page.locator('[data-field-id="preset-name"]').pressSequentially('Brand')
    await expect.poll(() => fieldError(page, 'preset-name').count(), POLL).toBe(0)
    await page.locator('[data-field-id="preset-id"]').fill('brand')
    await expect.poll(() => fieldError(page, 'preset-id').count(), POLL).toBe(0)
    expect(problems.pageErrors).toEqual([])
  }, 180_000)

  it('says the starter files failed when the scaffold step is refused, with no success toast', async () => {
    /** Browser page of the signed-up user. */
    const page = await freshPage()
    /** Page errors collected during the case. */
    const problems = watchProblems(page)
    await signUp(page, stack.consoleUrl, 'cf-scaffold')
    /** Workspace path. */
    const wsPath = await createWorkspace(page, 'Scaffold Space')
    await failRoute(page, '**/cmd/project.applyScaffold', 503, 'CONSOLE_UPSTREAM_UNAVAILABLE')
    await createProject(page, wsPath, 'Half Made', 'half-made')
    await expect.poll(() => bannerText(page), POLL).toContain(en('project.scaffoldFailed'))
    // The project exists, so the console opens it and keeps saying its starter files are missing.
    expect(new URL(page.url()).pathname).toBe(`${wsPath}/p/half-made`)
    expect(await bannerText(page)).toContain(en('err.upstreamUnavailable'))
    expect(await toastText(page)).not.toContain(en('project.created'))
    await page.unroute('**/cmd/project.applyScaffold')
    expect(problems.pageErrors).toEqual([])
  }, 180_000)

  it('shows in the link-folder dialog why no connection code was issued', async () => {
    /** Browser page of the signed-up user. */
    const page = await freshPage()
    await signUp(page, stack.consoleUrl, 'cf-link')
    /** Workspace path. */
    const wsPath = await createWorkspace(page, 'Link Space')
    await createProject(page, wsPath, 'Linked', 'linked')
    await page.waitForURL((u) => u.pathname.endsWith('/p/linked'), { timeout: 20_000 })
    await page.waitForLoadState('networkidle')
    await failRoute(page, '**/cmd/link.mintCode', 503, 'CONSOLE_UPSTREAM_UNAVAILABLE')
    await page.locator('[data-testid="project-link-local-btn"]').click()
    /** Link dialog. */
    const dialog = page.locator('[role="dialog"]')
    await expect.poll(() => dialog.innerText(), POLL).toContain(en('project.linkCodeError'))
    expect(await dialog.innerText()).toContain(en('err.upstreamUnavailable'))
    await page.unroute('**/cmd/link.mintCode')
  }, 180_000)

  it('manages the account: name, email, password, sessions and personal tokens', async () => {
    /** Browser page of the signed-up user. */
    const page = await freshPage()
    /** Page errors collected during the case. */
    const problems = watchProblems(page)
    /** Signed-up owner of a fresh organization. */
    const user = await signUp(page, stack.consoleUrl, 'cf-account')
    await page.goto(`${stack.consoleUrl}/me`, { waitUntil: 'networkidle' })

    // Rename: toast, and the new name survives a reload.
    await page.locator('[data-field-id="profile-name"]').fill('Lin Renamed')
    await page.locator('[data-testid="profile-name-form-submit"]').click()
    await expect.poll(() => toastText(page), POLL).toContain(en('account.profileSaved'))
    await page.reload({ waitUntil: 'networkidle' })
    await expect
      .poll(() => page.locator('[data-field-id="profile-name"]').inputValue(), POLL)
      .toBe('Lin Renamed')

    // Email change: toast, and the confirmation mail goes to the new address.
    /** Requested new address. */
    const newEmail = `moved-${user.email}`
    await page.locator('[data-field-id="profile-new-email"]').fill(newEmail)
    await page.locator('[data-field-id="profile-email-password"]').fill(user.password)
    await page.locator('[data-testid="profile-email-form-submit"]').click()
    await expect.poll(() => toastText(page), POLL).toContain(en('account.emailChangeSent'))
    await expect.poll(async () => (await outboxFor(page, newEmail)).length, POLL).toBeGreaterThan(0)

    // A second browser signs in; this browser signs it out.
    /** Second browser signed in as the same user. */
    const other = await freshPage()
    await signIn(other, user.email, user.password)
    await page.reload({ waitUntil: 'networkidle' })
    /** Revoke buttons: one per session other than this browser. */
    const revokeSession = page.locator('[data-testid="profile-session-revoke-btn"]')
    await expect.poll(() => revokeSession.count(), POLL).toBe(1)
    await openAndConfirm(page, revokeSession.first())
    await expect.poll(() => toastText(page), POLL).toContain(en('account.sessionRevoked'))
    await expect.poll(() => revokeSession.count(), POLL).toBe(0)
    await other.goto(`${stack.consoleUrl}/me`, { waitUntil: 'networkidle' })
    await other.waitForURL((u) => u.pathname === '/login', { timeout: 10_000 })

    // Personal tokens: the secret shows once; revoking another token keeps it; revoking it hides it.
    /** One-time secret field. */
    const secret = page.locator('[data-testid="profile-pat-secret"]')
    await page.locator('[data-field-id="profile-pat-name"]').fill('first-token')
    await page.getByRole('button', { name: en('profile.createPatBtn') }).click()
    await expect.poll(() => secret.count(), POLL).toBe(1)
    await page.locator('[data-field-id="profile-pat-name"]').fill('second-token')
    await page.getByRole('button', { name: en('profile.createPatBtn') }).click()
    await expect
      .poll(() => rowWith(page, 'second-token', 'profile-token-revoke-btn').count(), POLL)
      .toBe(1)
    /** Secret of the second token. */
    const secondSecret = await secret.inputValue()
    expect(secondSecret.length).toBeGreaterThan(10)
    await openAndConfirm(
      page,
      rowWith(page, 'first-token', 'profile-token-revoke-btn').locator(
        '[data-testid="profile-token-revoke-btn"]'
      )
    )
    await expect.poll(() => toastText(page), POLL).toContain(en('account.tokenRevoked'))
    await expect
      .poll(() => rowWith(page, 'first-token', 'profile-token-revoke-btn').count(), POLL)
      .toBe(0)
    expect(await secret.inputValue()).toBe(secondSecret)
    await openAndConfirm(
      page,
      rowWith(page, 'second-token', 'profile-token-revoke-btn').locator(
        '[data-testid="profile-token-revoke-btn"]'
      )
    )
    await expect.poll(() => secret.count(), POLL).toBe(0)

    // Wrong current password: inline refusal, still signed in.
    /** New password, kept out of logs. */
    const newPassword = `${user.password}-next`
    await page.locator('[data-field-id="profile-current-password"]').fill('not-the-password-1')
    await page.locator('[data-field-id="profile-new-password"]').fill(newPassword)
    await page.locator('[data-field-id="profile-confirm-password"]').fill(newPassword)
    await page.locator('[data-testid="profile-password-form-submit"]').click()
    await expect
      .poll(async () => (await page.locator('[role="alert"]').allInnerTexts()).join('\n'), POLL)
      .toContain(en('account.errWrongPassword'))
    await page.reload({ waitUntil: 'networkidle' })
    expect(new URL(page.url()).pathname).toBe('/me')

    // Correct current password: success, and the new password signs in.
    await page.locator('[data-field-id="profile-current-password"]').fill(user.password)
    await page.locator('[data-field-id="profile-new-password"]').fill(newPassword)
    await page.locator('[data-field-id="profile-confirm-password"]').fill(newPassword)
    await page.locator('[data-testid="profile-password-form-submit"]').click()
    await expect.poll(() => toastText(page), POLL).toContain(en('account.passwordChanged'))
    await page.locator('[data-testid="profile-logout-btn"]').click()
    await page.waitForURL((u) => u.pathname === '/login', { timeout: 10_000 })
    await signIn(page, user.email, newPassword)
    expect(problems.pageErrors).toEqual([])
  }, 240_000)

  it('edits a JSON material by choosing and deletes it behind a confirm', async () => {
    /** Browser page of the signed-up user. */
    const page = await freshPage()
    /** Page errors collected during the case. */
    const problems = watchProblems(page)
    /** Changing requests the page sent. */
    const requests = new RequestLog(page)
    /** Signed-up owner of a fresh organization. */
    const user = await signUp(page, stack.consoleUrl, 'cf-gov')
    await openPolicies(page, user)
    await page.locator('[data-testid="governance-create-btn"]').click()
    /** Choice of a release check. */
    const staged = choice(page, /staging first/i)
    await staged.waitFor({ state: 'visible' })

    // Each choice goes into the source and back.
    await staged.click()
    expect((await draftSource(page)).requiredChecks).toEqual(['stagedFirst'])
    expect(await staged.getAttribute('data-state')).toBe('checked')

    // A refused save shows its reason; a structured edit then clears it.
    await page.locator('[data-field-id="gov-draft-name"]').fill('Release Policy')
    await failRoute(page, '**/cmd/governance.upsert', 400, 'COMMAND_INPUT_INVALID')
    await page.locator('[data-testid="gov-save-asset-btn"]').click()
    /** Editor dialog. */
    const dialog = page.locator('[role="dialog"]')
    await expect.poll(() => dialog.innerText(), POLL).toContain(en('err.inputInvalid'))
    await page.unroute('**/cmd/governance.upsert')
    await choice(page, /Zustand/).click()
    await expect.poll(() => dialog.innerText(), POLL).not.toContain(en('err.inputInvalid'))
    await editorTab(page, en('gov.tabSource'))
    expect(await fieldError(page, 'gov-draft-spec').count()).toBe(0)
    await editorTab(page, en('gov.tabStructured'))

    // Saved: the stored source holds the choices.
    await page.locator('[data-testid="gov-save-asset-btn"]').click()
    await expect.poll(() => toastText(page), POLL).toContain(en('gov.savedToast'))
    await dialog.waitFor({ state: 'hidden' })
    await rowWith(page, 'Release Policy', 'governance-preview-btn')
      .locator('[data-testid="governance-preview-btn"]')
      .click()
    /** Previewed stored source. */
    const stored = await page.locator('[role="dialog"]').innerText()
    expect(stored).toMatch(/"requiredChecks":\s*\[\s*"stagedFirst"\s*\]/)
    expect(stored).toMatch(/"allowedIntegrations":\s*\[\s*"store-zustand"\s*\]/)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })

    // Choices of a cancelled draft are forgotten when another material opens.
    await page.locator('[data-testid="governance-create-btn"]').click()
    await choice(page, /warnings/i).click()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await rowWith(page, 'Release Policy', 'governance-edit-btn')
      .locator('[data-testid="governance-edit-btn"]')
      .click()
    await expect.poll(() => staged.getAttribute('data-state'), POLL).toBe('checked')
    expect(await choice(page, /warnings/i).getAttribute('data-state')).toBe('unchecked')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })

    // Delete: Cancel sends nothing and keeps the row; Confirm removes it.
    /** Delete button of the saved material. */
    const del = rowWith(page, 'Release Policy', 'governance-delete-btn').locator(
      '[data-testid="governance-delete-btn"]'
    )
    await openAndCancel(page, del)
    expect(requests.count('governance.delete')).toBe(0)
    expect(await del.count()).toBe(1)
    await openAndConfirm(page, del)
    await expect.poll(() => toastText(page), POLL).toContain(en('gov.deletedToast'))
    await expect.poll(() => del.count(), POLL).toBe(0)
    expect(requests.count('governance.delete')).toBe(1)
    expect(problems.pageErrors).toEqual([])
  }, 180_000)

  it('promotes and rolls back only after the confirm', async () => {
    /** Browser page of the signed-up user. */
    const page = await freshPage()
    /** Page errors collected during the case. */
    const problems = watchProblems(page)
    /** Changing requests the page sent. */
    const requests = new RequestLog(page)
    await signUp(page, stack.consoleUrl, 'cf-deliver')
    /** Workspace path. */
    const wsPath = await createWorkspace(page, 'Deliver Space')
    await createProject(page, wsPath, 'Shipper', 'shipper')
    await page.waitForURL((u) => u.pathname.endsWith('/p/shipper'), { timeout: 20_000 })
    /** Project console path. */
    const projectPath = `${wsPath}/p/shipper`
    await pushVersion(page, projectPath, 'v1')
    await page.goto(`${stack.consoleUrl}${projectPath}/builds`, { waitUntil: 'networkidle' })
    /** First build. */
    const b1 = await buildToStaging(page, projectPath)
    /** Promote button. */
    const promote = page.locator('[data-testid="builds-promote-btn"]')
    /** Rollback button. */
    const rollback = page.locator('[data-testid="builds-rollback-btn"]')

    await openAndCancel(page, promote)
    expect(requests.count('promote')).toBe(0)
    expect((await envState(page, projectPath)).prod).toBe('')
    await openAndConfirm(page, promote)
    await expect.poll(async () => (await envState(page, projectPath)).prod, POLL).toBe(b1)

    await pushVersion(page, projectPath, 'v2')
    /** Second build. */
    const b2 = await buildToStaging(page, projectPath)
    expect(b2).not.toBe(b1)
    await openAndConfirm(page, promote)
    await expect.poll(async () => (await envState(page, projectPath)).prod, POLL).toBe(b2)

    await openAndCancel(page, rollback.first())
    expect(requests.count('rollback')).toBe(0)
    expect((await envState(page, projectPath)).prod).toBe(b2)
    await openAndConfirm(page, rollback.first())
    await expect.poll(async () => (await envState(page, projectPath)).prod, POLL).toBe(b1)
    expect(requests.count('rollback')).toBe(1)
    expect(problems.pageErrors).toEqual([])
  }, 240_000)

  it('holds a release back until another admin approves it, as the policy says', async () => {
    /** Browser page of the signed-up owner. */
    const page = await freshPage()
    /** Page errors collected during the case. */
    const problems = watchProblems(page)
    /** Owner of a fresh organization. */
    const owner = await signUp(page, stack.consoleUrl, 'cf-policy')
    /** Workspace path. */
    const wsPath = await createWorkspace(page, 'Policy Space')
    await createProject(page, wsPath, 'Guarded', 'guarded')
    await page.waitForURL((u) => u.pathname.endsWith('/p/guarded'), { timeout: 20_000 })
    /** Project console path. */
    const projectPath = `${wsPath}/p/guarded`
    await pushVersion(page, projectPath, 'v1')

    // The policy is made by choosing.
    await openPolicies(page, owner)
    await page.locator('[data-testid="governance-create-btn"]').click()
    await page.locator('[data-field-id="gov-draft-name"]').fill('Two People')
    await choice(page, new RegExp(en('gov.field.requireShipApproval'))).click()
    await page.locator('[data-testid="gov-save-asset-btn"]').click()
    await expect.poll(() => toastText(page), POLL).toContain(en('gov.savedToast'))

    // The staged build waits; the page names the policy and takes the request.
    await page.goto(`${stack.consoleUrl}${projectPath}/builds`, { waitUntil: 'networkidle' })
    /** Build on staging. */
    const build = await buildToStaging(page, projectPath)
    /** What holds the release back. */
    const gate = page.locator('[data-testid="release-gate"]')
    await expect.poll(() => gate.innerText(), POLL).toContain('Two People')
    expect(await page.locator('[data-testid="builds-promote-btn"]').isDisabled()).toBe(true)
    await page.locator('[data-testid="release-request-btn"]').click()
    await page.locator('[data-field-id="release-approval-note"]').fill('Sale page')
    await page.locator('[data-testid="release-approval-submit"]').click()
    await expect.poll(() => toastText(page), POLL).toContain(en('policy.requested'))
    await expect.poll(() => gate.innerText(), POLL).toContain('Sale page')
    expect(await page.locator('[data-testid="release-approve-btn"]').count()).toBe(0)

    // Another admin joins and approves.
    /** Browser of the second admin. */
    const adminPage = await freshPage()
    /** Second admin. */
    const admin = await signUp(adminPage, stack.consoleUrl, 'cf-approver', 'Ann Admin')
    /** Invitation answer. */
    const invited = await apiJson(page, `/api/t/${owner.orgId}/cmd/org.invite`, 'POST', {
      input: {
        invites: [{ email: admin.email, role: 'admin' }],
        idempotencyKey: crypto.randomUUID()
      }
    })
    expect(invited.status).toBe(200)
    await adminPage.goto((await outboxFor(page, admin.email))[0]?.link ?? '', {
      waitUntil: 'networkidle'
    })
    await adminPage.getByRole('button', { name: en('auth.acceptInviteBtn') }).click()
    await adminPage.waitForURL((u) => u.pathname === `/t/${owner.orgId}`, { timeout: 20_000 })
    await adminPage.goto(`${stack.consoleUrl}${projectPath}/builds`, { waitUntil: 'networkidle' })
    await adminPage.locator('[data-testid="release-approve-btn"]').click()
    await adminPage.locator('[data-testid="release-approval-submit"]').click()
    await expect.poll(() => toastText(adminPage), POLL).toContain(en('policy.approved'))

    // The owner can release now.
    await page.reload({ waitUntil: 'networkidle' })
    await expect.poll(() => gate.innerText(), POLL).toContain('Ann Admin')
    await openAndConfirm(page, page.locator('[data-testid="builds-promote-btn"]'))
    await expect.poll(async () => (await envState(page, projectPath)).prod, POLL).toBe(build)
    expect(problems.pageErrors).toEqual([])
  }, 240_000)

  it('invites, resends, revokes an invite and removes a member behind confirms', async () => {
    /** Browser page of the signed-up user. */
    const page = await freshPage()
    /** Page errors collected during the case. */
    const problems = watchProblems(page)
    /** Changing requests the page sent. */
    const requests = new RequestLog(page)
    /** Signed-up owner of a fresh organization. */
    const owner = await signUp(page, stack.consoleUrl, 'cf-owner')
    /** Address that is only invited. */
    const invitee = `cf-invitee-${owner.email}`
    await page.goto(`${stack.consoleUrl}/t/${owner.orgId}/members`, { waitUntil: 'networkidle' })

    // Malformed email: inline error, nothing sent; typing clears it.
    await page.locator('[data-testid="invite-member-trigger"]').click()
    await page.locator('[data-field-id="invite-member-email"]').fill('not-an-email')
    await page.locator('[data-testid="invite-submit-btn"]').click()
    await expect
      .poll(() => fieldError(page, 'invite-member-email').innerText(), POLL)
      .toBe(en('members.emailInvalid'))
    expect(requests.count('org.invite')).toBe(0)
    await page.locator('[data-field-id="invite-member-email"]').fill(invitee)
    await expect.poll(() => fieldError(page, 'invite-member-email').count(), POLL).toBe(0)

    // A refused invite keeps the dialog open and says why.
    await failRoute(page, '**/cmd/org.invite', 503, 'CONSOLE_UPSTREAM_UNAVAILABLE')
    await page.locator('[data-testid="invite-submit-btn"]').click()
    /** Invite dialog. */
    const dialog = page.locator('[role="dialog"]')
    await expect.poll(() => dialog.innerText(), POLL).toContain(en('err.upstreamUnavailable'))
    await page.unroute('**/cmd/org.invite')
    expect(await dialog.count()).toBe(1)

    // Sent; resent once (a second mail).
    await page.locator('[data-testid="invite-submit-btn"]').click()
    await expect.poll(() => toastText(page), POLL).toContain(en('member.invited'))
    await dialog.waitFor({ state: 'hidden' })
    await expect.poll(async () => (await outboxFor(page, invitee)).length, POLL).toBe(1)
    await rowWith(page, invitee, 'invite-resend-btn')
      .locator('[data-testid="invite-resend-btn"]')
      .click()
    await expect.poll(() => toastText(page), POLL).toContain(en('member.inviteResent'))
    await expect.poll(async () => (await outboxFor(page, invitee)).length, POLL).toBe(2)

    // Revoke asks first: Cancel keeps it, Confirm removes it.
    /** Revoke button of the invite. */
    const revoke = rowWith(page, invitee, 'invite-revoke-btn').locator(
      '[data-testid="invite-revoke-btn"]'
    )
    await openAndCancel(page, revoke)
    expect(requests.count('org.revokeInvite')).toBe(0)
    expect(await revoke.count()).toBe(1)
    await openAndConfirm(page, revoke)
    await expect.poll(() => toastText(page), POLL).toContain(en('member.inviteRevoked'))
    await expect.poll(() => revoke.count(), POLL).toBe(0)

    // A second user joins through an invite link, then is removed behind a confirm.
    /** Browser of the user who joins by invite. */
    const memberPage = await freshPage()
    /** User who joins the organization by invite. */
    const member = await signUp(memberPage, stack.consoleUrl, 'cf-member', 'Mei Member')
    await page.locator('[data-testid="invite-member-trigger"]').click()
    await page.locator('[data-field-id="invite-member-email"]').fill(member.email)
    await page.locator('[data-testid="invite-submit-btn"]').click()
    await dialog.waitFor({ state: 'hidden' })
    /** Invite link mailed to the member. */
    const link = (await outboxFor(page, member.email))[0]?.link ?? ''
    expect(link).toContain('/invite/')
    await memberPage.goto(link, { waitUntil: 'networkidle' })
    await memberPage.getByRole('button', { name: en('auth.acceptInviteBtn') }).click()
    await memberPage.waitForURL((u) => u.pathname === `/t/${owner.orgId}`, { timeout: 20_000 })
    await page.reload({ waitUntil: 'networkidle' })
    /** Remove button of the member. */
    const remove = rowWith(page, member.email, 'member-remove-btn').locator(
      '[data-testid="member-remove-btn"]'
    )
    await expect.poll(() => remove.count(), POLL).toBe(1)
    await openAndCancel(page, remove)
    expect(requests.count('org.removeMember')).toBe(0)
    expect(await remove.count()).toBe(1)
    await openAndConfirm(page, remove)
    await expect.poll(() => toastText(page), POLL).toContain(en('member.removed'))
    await expect.poll(() => remove.count(), POLL).toBe(0)
    expect(problems.pageErrors).toEqual([])
  }, 240_000)
})
