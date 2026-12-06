/**
 * Real Chromium test of the ops notes WebSocket stream in the production build of
 * `examples/product-admin` against a dev part-service: a note sent from one dashboard shows on
 * another, and after the service restarts on the same port the connection goes through
 * `reconnecting` back to `open` and a new note again reaches both dashboards.
 */
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { Page } from '@playwright/test'
import {
  buildApp,
  freePort,
  rootRequire,
  startService,
  startStaticServer,
  stopService
} from './live-service.ts'

/** Temp directories removed after the suite. */
const tempDirs: string[] = []

afterAll(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Waits until the notes connection of `page` shows `state`. */
async function waitForState(page: Page, state: string): Promise<void> {
  await expect
    .poll(() => page.getByTestId('dashboard-notes-state').textContent(), { timeout: 20_000 })
    .toContain(state)
}

/** Sends `text` from the note input of `page`. */
async function sendNote(page: Page, text: string): Promise<void> {
  await page.getByTestId('ops-notes-input').fill(text)
  await page.getByTestId('ops-notes-send').click()
}

/** Waits until the notes list of `page` shows `text`. */
async function waitForNote(page: Page, text: string): Promise<void> {
  await expect
    .poll(() => page.getByTestId('ops-notes-list').textContent(), { timeout: 10_000 })
    .toContain(text)
}

describe('examples/product-admin ops notes in Chromium', () => {
  it('share notes between dashboards and recover after the service restarts', async () => {
    /** Work directory. */
    const root = mkdtempSync(join(tmpdir(), 'product-admin-notes-'))
    tempDirs.push(root)
    /** Service port, kept across the restart. */
    const port = await freePort()
    /** Back office address of the service. */
    const api = `http://127.0.0.1:${port}/demo/admin`
    /** Service data directory, kept across the restart. */
    const data = join(root, 'data')
    /** Built app. */
    const dist = await buildApp(root, api)
    /** Static server of the built app. */
    const site = await startStaticServer(dist)
    /** Running service. */
    let service = await startService(port, data, site.origin)
    /** Chromium. */
    const pw = rootRequire('@playwright/test') as typeof import('@playwright/test')
    const browser = await pw.chromium.launch()
    try {
      /** Dashboard that sends. */
      const sender = await browser.newPage()
      /** Dashboard that only listens. */
      const listener = await browser.newPage()
      for (const page of [sender, listener]) {
        await page.goto(`${site.origin}/dashboard`)
        await waitForState(page, 'open')
      }
      await sendNote(sender, 'restock aurora headphones')
      await waitForNote(listener, 'restock aurora headphones')
      await waitForNote(sender, 'restock aurora headphones')
      expect(await sender.getByTestId('ops-notes-input').inputValue()).toBe('')

      await stopService(service)
      await waitForState(listener, 'reconnecting')
      service = await startService(port, data, site.origin)
      for (const page of [sender, listener]) await waitForState(page, 'open')
      await sendNote(sender, 'audit carrier rates')
      for (const page of [sender, listener]) await waitForNote(page, 'audit carrier rates')
      /** Note ids on the listener, newest first. */
      const ids = await listener
        .locator('[data-note-id]')
        .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-note-id')))
      expect(ids).toHaveLength(2)
      expect(new Set(ids).size).toBe(2)
    } finally {
      await browser.close()
      await stopService(service)
      site.server.close()
      await once(site.server, 'close')
    }
  }, 240_000)
})
