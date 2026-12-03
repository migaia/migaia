/**
 * The editor links a unit to its source in VS Code: one resolver builds `vscode://file/<abs>` and
 * adds the line of the unit's `run` function when it has one.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scanProject } from '../src/index.ts'
import { unitSourceUrl, vscodeFileUrl } from '../src/unit-source.ts'

/** Temp project root of the current test. */
let root = ''

/** Writes a project-relative file. */
function put(rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'unit-source-url-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'src' }))
  put(
    'effects/load.ts',
    `import { defineEffect } from '@migaia/part-host'

export default defineEffect({ run: 'load', writes: [] })

/** Loads. */
export async function load() {
  return 1
}
`
  )
  put(
    'stores/ui.ts',
    `import { defineStore } from '@migaia/part-host'

export const initial = { open: false }

export default defineStore({ initial: 'initial' })
`
  )
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('unit source url', () => {
  it('links an effect to the line of its run function', async () => {
    const project = await scanProject(root)
    const unit = project.units.get('effect:load')
    expect(unit).toBeDefined()
    expect(unitSourceUrl(unit!)).toBe(`vscode://file${join(root, 'effects/load.ts')}:6`)
  })

  it('links a unit without run to its file', async () => {
    const project = await scanProject(root)
    const unit = project.units.get('store:ui')
    expect(unitSourceUrl(unit!)).toBe(`vscode://file${join(root, 'stores/ui.ts')}`)
  })

  it('builds the same link for a file and an optional line', () => {
    expect(vscodeFileUrl('/a/b.ts')).toBe('vscode://file/a/b.ts')
    expect(vscodeFileUrl('/a/b.ts', 3)).toBe('vscode://file/a/b.ts:3')
  })
})
