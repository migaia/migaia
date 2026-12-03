/**
 * The editor is metadata down to its controls. A studio part is an escape leaf (one value editor,
 * one action group, or one element that needs a browser API the metadata cannot express); rows,
 * lists, sections and forms are editor metadata. So:
 *
 * - Every part's folder holds at most 150 lines, whatever its kind;
 * - A part never renders another part: no part folder imports a value from another part folder
 *   (type-only imports are allowed).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Folder holding one sub-folder per studio part. */
const PARTS_DIR = resolve(import.meta.dirname, '../src/parts')

/** Line bound of every part's folder. */
const PART_LINES = 150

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
  it.each(PARTS)('%s stays within 150 lines', (part) => {
    /** Lines in the part's folder. */
    const lines = sourceFiles(join(PARTS_DIR, part)).reduce(
      (sum, file) => sum + readFileSync(file, 'utf8').split('\n').length,
      0
    )
    expect(lines, `${part}: ${lines} lines`).toBeLessThanOrEqual(PART_LINES)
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
