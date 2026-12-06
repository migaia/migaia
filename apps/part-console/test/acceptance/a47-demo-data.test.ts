/**
 * A47 Demo data — a user copies the Demo's product admin and opens it in the editor. The preview
 * requests the sample backend of the running service and shows its records, so the copied project
 * does not start as a set of empty pages.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createWorkspace,
  demoOrgId,
  openContext,
  signUp,
  startStack,
  type IStack
} from './harness.ts'
import { copyDemoProject, openEditor, previewFrame } from './flows.ts'

let stack: IStack
let context: BrowserContext
let page: Page
/** Console path of the user's copy of the Demo product admin. */
let project = ''
/** Requests the browser sent to the sample backend, as `status url`. */
const backendCalls: string[] = []

beforeAll(async () => {
  stack = await startStack()
  context = await openContext(stack, { locale: 'zh', theme: 'dark' })
  page = await context.newPage()
  page.on('response', (response) => {
    if (response.url().includes('/demo/admin/')) {
      backendCalls.push(`${response.status()} ${response.url()}`)
    }
  })
  await signUp(page, stack.consoleUrl, 'a47')
  await createWorkspace(page, 'shop')
  const demo = await demoOrgId(page)
  project = await copyDemoProject(page, stack.consoleUrl, demo, 'product-admin')
}, 240_000)

afterAll(async () => {
  await stack?.stop()
})

describe('A47 Demo data', () => {
  it('shows sample backend records in the preview of a copied product admin', async () => {
    await openEditor(page, stack.consoleUrl, project)
    await expect
      .poll(() => backendCalls.filter((call) => call.startsWith('200 ')).length, {
        timeout: 20_000
      })
      .toBeGreaterThan(0)
    // Every answered request went to the running service, not to the address in the repo.
    for (const call of backendCalls) expect(call).toContain(`${stack.catalogUrl}/demo/admin/`)
    // The dashboard lists the five warehouses the backend returns.
    await expect
      .poll(() => previewFrame(page).locator('body').innerText(), { timeout: 20_000 })
      .toMatch(/Shenzhen|Frankfurt|深圳|法兰克福/)
  })
})
