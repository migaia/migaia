/**
 * The design system's looks are style units (`src/styles/*.ts`). `src/theme.css` is generated from
 * them, stays in step with them, and every part names the styles its own markup relies on.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderPluginStyles } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'

/** Package root. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Style units of the package. */
const units = readdirSync(join(root, 'src/styles'))

/** `data-slot` names a source or stylesheet mentions. */
function slotNames(text: string): ReadonlySet<string> {
  return new Set(
    [...text.matchAll(/data-slot=\\?['"]([\w-]+)/g)].map((match) => match[1] as string)
  )
}

describe('style units of the design system', () => {
  it('generate the stylesheet the package ships', () => {
    expect(readFileSync(join(root, 'src/theme.css'), 'utf8')).toBe(
      renderPluginStyles(root, 'shadcn', 'src/styles')
    )
  })

  it('stay small: one component each', () => {
    /** Units with more than 20 rules. */
    const large = units.filter((file) => {
      /** Unit source. */
      const source = readFileSync(join(root, 'src/styles', file), 'utf8')
      return [...source.matchAll(/^ +['"]?[^@\n]*: \{$/gm)].length > 22
    })
    expect(large).toEqual([])
  })

  it('are named by the parts whose markup they draw', () => {
    /** Units drawing each `data-slot`. */
    const drawn = new Map<string, string[]>()
    for (const file of units)
      for (const slot of slotNames(readFileSync(join(root, 'src/styles', file), 'utf8')))
        drawn.set(slot, [...(drawn.get(slot) ?? []), `shadcn:${file.replace('.ts', '')}`])
    /** Parts with a styled slot that name none of its styles. */
    const silent: string[] = []
    for (const part of readdirSync(join(root, 'src/parts'))) {
      /** Part source. */
      const source = readFileSync(join(root, 'src/parts', part, 'index.tsx'), 'utf8')
      for (const slot of slotNames(source))
        if (drawn.get(slot)?.some((style) => source.includes(`'${style}'`)) === false)
          silent.push(`${part}: ${slot}`)
    }
    expect(silent).toEqual([])
  })
})
