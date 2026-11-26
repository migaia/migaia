import { test, expect } from '@playwright/test'
import { openHarness } from './open-harness.ts'

test('localStorageHost 写满真实配额时抛 QUOTA_EXCEEDED', async ({ page }) => {
  await openHarness(page)
  const result = await page.evaluate(() => window.runLocalStorageQuotaScenario())
  expect(result.wroteCount).toBeGreaterThan(0)
  expect(result.quotaErrorCode).toBe('QUOTA_EXCEEDED')
  expect(result.optionsCode).toBe('INVALID_CONFIG')
})

test('真实浏览器页面中的 Storage 异常归一化并保留 cause', async ({ page }) => {
  await openHarness(page)
  await expect(page.evaluate(() => window.runStorageFailureScenario())).resolves.toEqual({
    code: 'BACKEND_UNAVAILABLE',
    hasCause: true,
    invalidStorageCode: 'INVALID_CONFIG',
    invalidLengthCode: 'INVALID_CONFIG',
    invalidNamespaceCode: 'INVALID_CONFIG',
    invalidStorageMethodCode: 'INVALID_CONFIG',
    codecPhysicalClear: true,
    partialClearCode: 'BACKEND_UNAVAILABLE',
    partialClearOperation: 'local.clearAll',
    partialClearKey: 'second',
    snapshotClearCode: 'BACKEND_UNAVAILABLE',
    snapshotClearOperation: 'local.clearAll',
    reentrantAbortCode: 'ABORTED',
    reentrantAbortOperation: undefined,
    reentrantAbortKeyMatchesRemaining: false,
    incoherentClearCode: 'BACKEND_UNAVAILABLE',
    incoherentClearOperation: 'local.clearAll',
    incoherentClearPreservedValues: true
  })
})

test('native text backends isolate configured organization targets and preserve unique writers', async ({
  page
}) => {
  await openHarness(page)
  const result = await page.evaluate(() => window.runBrowserTextOrgScenario())
  expect(result).toEqual({
    combinations: 6,
    defaultShared: true,
    isolated: true,
    dropIsolated: true,
    physicalPrefix: true,
    uniqueConflicts: 6
  })
})
