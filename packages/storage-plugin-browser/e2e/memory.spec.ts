import { expect, test } from '@playwright/test'
import { openHarness } from './open-harness.ts'

test('Memory 隔离复合 record key 的输入与迭代输出引用', async ({ page }) => {
  await openHarness(page)
  const result = await page.evaluate(() => window.runMemoryCompositeKeyOwnershipScenario())
  expect(result).toEqual({
    directStable: true,
    transactionStable: true,
    iterationStable: true,
    rangeStable: true
  })
})
