/**
 * Shared Playwright harness navigation helper: waits for the E2E entry module (`e2e/main.ts`) to
 * finish evaluating (`window.__e2eReady === true`) before specs invoke `window.run*Scenario()`,
 * retrying once on a transient Vite dev-server module load race.
 */
import type { Page } from '@playwright/test'

/** Checks whether the E2E module entry has finished registering every scenario on `window`. */
function isHarnessReady(): boolean {
  return (window as unknown as { readonly __e2eReady?: boolean }).__e2eReady === true
}

/** Waits until `e2e/main.ts` has finished registering every scenario on `page`. */
export async function waitForHarnessReady(page: Page): Promise<void> {
  await page.waitForFunction(isHarnessReady, undefined, { timeout: 10_000 })
}

/** Navigates `page` to `path` and waits until `e2e/main.ts` has finished registering scenarios. */
export async function openHarness(page: Page, path = '/'): Promise<void> {
  await page.goto(path, { waitUntil: 'load' })
  /** True when the first navigation completed module evaluation cleanly. */
  const ready = await page
    .waitForFunction(isHarnessReady, undefined, { timeout: 5_000 })
    .then(() => true)
    .catch(() => false)
  if (ready) return
  await page.reload({ waitUntil: 'load' })
  await waitForHarnessReady(page)
}
