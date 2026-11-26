import { expect, test } from '@playwright/test'
import { openHarness } from './open-harness.ts'

test('native IndexedDB organizations retain the configured default and delete only their databases', async ({
  page
}) => {
  await openHarness(page)
  const result = await page.evaluate(() => window.runBrowserIndexedDbOrgScenario())
  expect(result).toEqual({
    combinations: 2,
    defaultShared: true,
    isolated: true,
    deleted: true,
    reused: true
  })
})
