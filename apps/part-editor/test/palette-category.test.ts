/**
 * Every palette category a shadcn part declares resolves to a localized heading, so the Chinese
 * editor never shows a raw category id such as `table-cell`.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { scanProject } from '@migaia/part-host'
import { resolvePaletteCategory } from '../metadata/helpers/palette-category.ts'
import { studioMessages } from '../metadata/messages/studio.ts'

/** Temporary project enabling only the shadcn plugin. */
const projectRoot = mkdtempSync(join(tmpdir(), 'palette-category-'))

afterAll(() => {
  rmSync(projectRoot, { recursive: true, force: true })
})

describe('palette categories', () => {
  it('localizes every category a shadcn part declares', async () => {
    writeFileSync(
      join(projectRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'palette' })
    )
    writeFileSync(
      join(projectRoot, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
    )
    /** Scanned project. */
    const project = await scanProject(projectRoot)
    /** Distinct categories of the shadcn parts. */
    const categories = new Set<string>()
    for (const unit of project.units.values()) {
      /** Editor category of this unit, when it is a part with one. */
      const category = (unit.config as { editor?: { category?: unknown } }).editor?.category
      if (unit.id.startsWith('shadcn:') && typeof category === 'string') categories.add(category)
    }
    expect(categories.size).toBeGreaterThan(0)
    expect(
      [...categories].filter(
        (category) => resolvePaletteCategory(category, category, studioMessages.zh) === category
      )
    ).toEqual([])
  })
})
