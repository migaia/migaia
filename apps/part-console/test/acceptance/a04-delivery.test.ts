/**
 * Acceptance A04 — the delivery loop through the UI only: copy Demo, open the editor from the
 * console, publish, open the staged app, promote, edit, publish again, promote, roll back. Each
 * deployed app must run and serve the expected version. Reviewer-owned; do not edit.
 */
import type { Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  demoOrgId,
  openContext,
  shot,
  signUp,
  startStack,
  watchProblems,
  type IStack
} from './harness.ts'
import {
  buttonClass,
  copyDemoProject,
  openEditor,
  previewFrame,
  RELOAD_LABEL,
  publish,
  readDeployedApp,
  selectNode,
  setButtonVariant
} from './flows.ts'

/** Stack shared by the whole file. */
let stack: IStack

beforeAll(async () => {
  stack = await startStack()
}, 120_000)

afterAll(async () => {
  await stack?.stop()
})

/**
 * Clicks delivery button `testId`, confirms, and waits for the `action` answer for production;
 * returns its status. A fixed pause here was shorter than a promote under machine load, so
 * production was read before it changed.
 */
async function confirmDelivery(page: Page, testId: string, action: string): Promise<number> {
  /** Answer of the delivery request. */
  const answer = page.waitForResponse(
    (r) => r.url().includes(`/env/prod/${action}`) && r.request().method() === 'POST',
    { timeout: 60_000 }
  )
  await page.locator(`[data-testid="${testId}"]`).click()
  await page.locator('[data-testid="confirm-action-submit"]').click()
  return (await answer).status()
}

describe('A04 delivery loop', () => {
  it('publishes, stages, promotes and rolls back real builds of an edited copy', async () => {
    const context = await openContext(stack, { locale: 'zh', theme: 'dark' })
    const page = await context.newPage()
    const problems = watchProblems(page)
    await signUp(page, stack.consoleUrl, 'a04')
    await createWorkspace(page, 'shop')
    const demo = await demoOrgId(page)
    const project = await copyDemoProject(page, stack.consoleUrl, demo)

    // The editor shows the copy's own title.
    await openEditor(page, stack.consoleUrl, project)
    expect(await page.evaluate(() => document.body.innerText)).toContain('Acme Orders App 副本')
    expect(await publish(page)).toBe(200)

    // Build 1: staged app runs; promote it to production.
    await page.goto(`${stack.consoleUrl}${project}/builds`, { waitUntil: 'networkidle' })
    const staged = await page
      .locator('[data-testid="builds-open-staged-link"]')
      .getAttribute('href')
    expect(staged).toContain('/envs/staging/')
    const v1 = await readDeployedApp(context, `${stack.consoleUrl}${staged}`)
    expect(v1.reloadClass).not.toBe('')
    expect(v1.reloadClass).not.toMatch(/(^|\s)text-destructive(\s|$)/)
    expect(await confirmDelivery(page, 'builds-promote-btn', 'promote')).toBe(200)
    const prodUrl = `${stack.consoleUrl}/api${project}/envs/prod/`
    expect((await readDeployedApp(context, prodUrl)).reloadClass).not.toMatch(
      /(^|\s)text-destructive(\s|$)/
    )

    // Edit: the reload button becomes destructive in the editor preview.
    await openEditor(page, stack.consoleUrl, project)
    await selectNode(page, 'reload')
    await setButtonVariant(page, 'secondary', 'destructive')
    await expect
      .poll(async () => buttonClass(previewFrame(page), RELOAD_LABEL), { timeout: 10_000 })
      .toMatch(/(^|\s)text-destructive(\s|$)/)
    await shot(page, 'a04-editor-after-edit')
    expect(await publish(page)).toBe(200)

    // Build 2: staged and, after promote, production serve the edit.
    await page.goto(`${stack.consoleUrl}${project}/builds`, { waitUntil: 'networkidle' })
    expect((await readDeployedApp(context, `${stack.consoleUrl}${staged}`)).reloadClass).toMatch(
      /(^|\s)text-destructive(\s|$)/
    )
    expect(await confirmDelivery(page, 'builds-promote-btn', 'promote')).toBe(200)
    expect((await readDeployedApp(context, prodUrl)).reloadClass).toMatch(
      /(^|\s)text-destructive(\s|$)/
    )

    // Rollback returns production to build 1.
    expect(await confirmDelivery(page, 'builds-rollback-btn', 'rollback')).toBe(200)
    await shot(page, 'a04-builds-after-rollback')
    expect((await readDeployedApp(context, prodUrl)).reloadClass).not.toMatch(
      /(^|\s)text-destructive(\s|$)/
    )

    await context.close()
    expect(problems.pageErrors).toEqual([])
  }, 300_000)
})
