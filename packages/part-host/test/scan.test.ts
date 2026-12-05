import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HostErrorCode, scanProject } from '../src/index.ts'

/** Example project used as the scan fixture (the A-total business app). */
const EXAMPLE = resolve(import.meta.dirname, '../../../examples/product-admin')

/** Temporary copies removed after each case. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Copies the example project into a temp dir so a case can add broken files. */
function copyExample(): string {
  /** Temp root holding the copy. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-scan-'))
  temps.push(root)
  cpSync(EXAMPLE, root, { recursive: true, filter: (src) => !src.includes('node_modules') })
  return root
}

describe('scanProject', () => {
  it('recognises every unit kind and id of the example project', async () => {
    /** Scanned example project. */
    const project = await scanProject(EXAMPLE)
    /** `kind:id` keys of every scanned project-owned unit. */
    const keys = new Set(
      [...project.units.values()]
        .filter((u) => u.origin === 'project')
        .map((u) => `${u.kind}:${u.id}`)
    )
    for (const key of [
      'store:dialog-state',
      'store:bulk-tray',
      'derive:category-tree',
      'resource:products-api',
      'effect:product-actions',
      'model:new-product-valibot',
      'context:operator-prefs',
      'errors:admin-errors',
      'messages:admin',
      'part:operator-currency-badge'
    ]) {
      expect(keys.has(key), key).toBe(true)
    }
    expect(project.pages.map((p) => p.id)).toEqual(
      expect.arrayContaining(['products', 'orders', 'categories', 'product-detail'])
    )
  })

  it('rejects a unit file whose name is not a lowercase kebab-case id, naming the file', async () => {
    /** Copy with an invalid store file name. */
    const root = copyExample()
    writeFileSync(
      join(root, 'stores', 'BadName.ts'),
      `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'x' })\nexport const x = {}\n`
    )
    await expect(scanProject(root)).rejects.toMatchObject({
      code: HostErrorCode.INVALID_UNIT_ID,
      message: expect.stringContaining('BadName.ts')
    })
  })

  it('rejects a module whose default export is not the matching define factory', async () => {
    /** Copy with a store module exporting the wrong factory. */
    const root = copyExample()
    writeFileSync(
      join(root, 'stores', 'wrong-kind.ts'),
      `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: [], compute: 'c' })\nexport function c() { return 1 }\n`
    )
    await expect(scanProject(root)).rejects.toMatchObject({
      code: HostErrorCode.INVALID_DEFAULT_EXPORT,
      message: expect.stringContaining('wrong-kind.ts')
    })
  })
})
