/**
 * Before a hosted edit runs, the files it may write are copied so a failed catalog push can put
 * them back. Edit commands other than text edits write messages too (a generated form adds its
 * labels), so every edit backs up the message units, and the page it edits.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { editBackupPaths } from '../src/edit-backup.ts'

/** Temp project root of the current test. */
let root = ''

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('hosted edit backup', () => {
  it('backs up the page and every message unit for a generated form', () => {
    root = mkdtempSync(join(tmpdir(), 'edit-backup-'))
    mkdirSync(join(root, 'messages'))
    writeFileSync(join(root, 'messages', 'app.ts'), '')
    writeFileSync(join(root, 'messages', 'notes.md'), '')
    expect(
      editBackupPaths(root, 'generate-form', { page: 'form', parentId: 'form-root' }).sort()
    ).toEqual(['messages/app.ts', 'messages/common.ts', 'pages/form.json'])
  })

  it('backs up the named message unit of a text edit', () => {
    root = mkdtempSync(join(tmpdir(), 'edit-backup-'))
    expect(
      editBackupPaths(root, 'set-i18n-text', { page: 'home', unitId: 'orders' }).sort()
    ).toEqual(['messages/orders.ts', 'pages/home.json'])
  })
})
