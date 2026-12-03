/**
 * The editor is metadata down to its controls. A studio part is a control (one value editor or one
 * action group) or a surface (a part that needs a browser API the metadata cannot express); rows,
 * lists, sections and forms are editor metadata. So:
 *
 * - a control's folder holds at most 150 lines, a surface's folder at most 400;
 * - a part never renders another part: no part folder imports a value from another part folder
 *   (type-only imports are allowed).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Folder holding one sub-folder per studio part. */
const PARTS_DIR = resolve(import.meta.dirname, '../src/parts')

/** Line bound of a control's folder. */
const CONTROL_LINES = 150

/** Line bound of a surface's folder. */
const SURFACE_LINES = 400

/** Surfaces and the browser API each needs; every other part is a control. */
const SURFACES: Readonly<Record<string, string>> = {
  canvas: 'preview frame, pointer hit testing and overlay geometry',
  'layout-designer': 'grid drag and resize geometry of the region board',
  'behaviour-code-panel': 'code text area with caret and selection handling',
  'agent-map-panel': 'subscription to the dev server agent-map events'
}

/** Source files (`.ts`, `.tsx`) under `dir`, recursively. */
function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    /** Absolute path of the entry. */
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) sourceFiles(path, out)
    else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) out.push(path)
  }
  return out
}

/** Studio part folder names. */
const PARTS = readdirSync(PARTS_DIR).filter((entry) =>
  statSync(join(PARTS_DIR, entry)).isDirectory()
)

/** Matches a value import (not `import type`) whose specifier enters another part folder. */
const PART_IMPORT = /^import (?!type\b)[^;]*?from '\.\.\/([a-z0-9-]+)\//gm

describe('studio part granularity', () => {
  it.each(PARTS)('%s stays within the bound of its kind', (part) => {
    /** Lines in the part's folder. */
    const lines = sourceFiles(join(PARTS_DIR, part)).reduce(
      (sum, file) => sum + readFileSync(file, 'utf8').split('\n').length,
      0
    )
    /** Bound of the part's kind. */
    const bound = part in SURFACES ? SURFACE_LINES : CONTROL_LINES
    expect(lines, `${part}: ${lines} lines, bound ${bound}`).toBeLessThanOrEqual(bound)
  })

  it.each(PARTS)('%s renders no other studio part', (part) => {
    /** Other part folders this part imports values from. */
    const imported = new Set<string>()
    for (const file of sourceFiles(join(PARTS_DIR, part))) {
      for (const match of readFileSync(file, 'utf8').matchAll(PART_IMPORT)) {
        if (match[1] !== undefined) imported.add(match[1])
      }
    }
    expect([...imported], part).toEqual([])
  })
})
