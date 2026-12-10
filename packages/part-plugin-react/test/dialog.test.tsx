/** Acceptance test for `ShellDialogHostProvider`: confirm/then, cancel/null, and FIFO queue. */
import { afterEach, describe, expect, it } from 'vitest'
import {
  cleanupTemps,
  launchProjectInBrowser,
  makeTempProject,
  writeFile
} from './helpers/browser-harness.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

describe('ShellDialogHostProvider and event-chain dialog steps', () => {
  it('resolves confirm/cancel results and drains queued dialogs in FIFO order', async () => {
    const root = makeTempProject(temps, 'part-dialog-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'dialog' }))

    writeFile(
      root,
      'stores/log.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { status: 'idle', order: '' }
export default defineStore({ initial: 'initial' })
`
    )
    writeFile(
      root,
      'parts/actions.tsx',
      `import { definePart } from '@migaia/part-host'
export function Actions({
  status,
  onAsk,
  onQueueTwo
}: {
  status?: string
  onAsk?: () => void
  onQueueTwo?: () => void
}) {
  return (
    <div>
      <span id="status">{status}</span>
      <button id="ask-btn" onClick={onAsk}>ask</button>
      <button id="queue-btn" onClick={onQueueTwo}>queue two</button>
    </div>
  )
}
export default definePart({
  component: 'Actions',
  props: { status: 'string' },
  events: ['ask', 'queueTwo']
})
`
    )
    // Use JSON string literal to avoid `no-thenable` lint rule on `then` property.
    writeFile(
      root,
      'pages/home.json',
      `{
  "id": "home",
  "route": "/",
  "root": {
    "id": "actions",
    "part": "actions",
    "bind": { "status": { "store": "log", "select": "status" } },
    "on": {
      "ask": {
        "steps": [
          {
            "dialog": "confirm-delete",
            "title": "Delete item?",
            "message": "Cannot undo.",
            "confirmLabel": "Confirm",
            "cancelLabel": "Cancel",
            "then": [
              {
                "when": { "$eq": [{ "$result": true }, true] },
                "set": { "store": "log", "select": "status" },
                "value": "confirmed",
                "else": [
                  { "set": { "store": "log", "select": "status" }, "value": "cancelled" }
                ]
              }
            ]
          }
        ]
      }
    }
  }
}
`
    )

    const session = await launchProjectInBrowser(
      root,
      `import { createRoot } from 'react-dom/client'
import { openAppDialog } from '@migaia/part-runtime/shell'
import { ShellDialogHostProvider } from '@migaia/part-plugin-react/shell'
import { Page_home } from './.gen/pages/home.tsx'

;(window as any).__queueDialogs = () => {
  const results: string[] = []
  ;(window as any).__fifoResults = results
  void openAppDialog({ id: 'first', title: 'First Dialog', confirmLabel: 'Yes1', cancelLabel: 'No1' }).then((r) => {
    results.push('first:' + String(r))
  })
  void openAppDialog({ id: 'second', title: 'Second Dialog', confirmLabel: 'Yes2', cancelLabel: 'No2' }).then((r) => {
    results.push('second:' + String(r))
  })
}

createRoot(document.getElementById('root')!).render(
  <ShellDialogHostProvider>
    <Page_home />
  </ShellDialogHostProvider>
)
`
    )

    try {
      const { page, errors } = session
      // 1. Confirm resolves truthy and executes `then` confirmed branch.
      await page.click('#ask-btn')
      await page.waitForSelector('[role="dialog"]')
      // A lone dialog shows no queue count; the count only tells that more dialogs wait.
      expect(await page.locator('[data-testid="dialog-queue-badge"]').count()).toBe(0)
      await page.getByRole('button', { name: 'Confirm' }).click()
      await page.waitForFunction(
        () => document.querySelector('#status')?.textContent === 'confirmed'
      )

      // 2. Cancel resolves null and executes `else` cancelled branch.
      await page.click('#ask-btn')
      await page.waitForSelector('[role="dialog"]')
      await page.getByRole('button', { name: 'Cancel' }).click()
      await page.waitForFunction(
        () => document.querySelector('#status')?.textContent === 'cancelled'
      )

      // 3. Queueing two dialogs opens First, then Second immediately after First closes (FIFO).
      await page.evaluate(() =>
        (window as unknown as { __queueDialogs: () => void }).__queueDialogs()
      )
      await page.waitForSelector('[role="dialog"]')
      expect(await page.textContent('[role="dialog"]')).toContain('First Dialog')
      expect(await page.textContent('[data-testid="dialog-queue-badge"]')).toBe('2')
      await page.getByRole('button', { name: 'Yes1' }).click()

      await page.waitForFunction(() =>
        (document.querySelector('[role="dialog"]')?.textContent ?? '').includes('Second Dialog')
      )
      await page.getByRole('button', { name: 'No2' }).click()

      await page.waitForFunction(
        () => ((window as unknown as { __fifoResults?: string[] }).__fifoResults?.length ?? 0) === 2
      )
      const fifo = await page.evaluate(
        () => (window as unknown as { __fifoResults: string[] }).__fifoResults
      )
      expect(fifo).toEqual(['first:true', 'second:null'])
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 45_000)
})
