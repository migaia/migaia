/**
 * Renaming a unit kept as a folder (`parts/hero/index.tsx` with files beside it) moves the whole
 * folder to the new id, so the files the entry imports by relative path move with it. A target id
 * already taken as a folder or a file is refused and changes nothing.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, HostErrorCode, renameAddress, scanProject } from '../src/index.ts'

/** Temp project folders removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Writes `text` to `path` under `root`, creating folders. */
function put(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}

/** New project with part `hero` kept as a folder whose entry imports a file beside it. */
function seed(): string {
  /** Project folder. */
  const root = mkdtempSync(join(tmpdir(), 'part-rename-folder-'))
  roots.push(root)
  put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'site' }))
  put(root, 'parts/hero/label.ts', "export const label = 'Hero'\n")
  put(
    root,
    'parts/hero/index.tsx',
    [
      "import { definePart } from '@migaia/part-host'",
      "import { label } from './label.ts'",
      "export default definePart({ component: 'Hero', props: { title: 'string' }, events: [] })",
      'export function Hero() { return <div>{label}</div> }',
      ''
    ].join('\n')
  )
  put(
    root,
    'pages/home.json',
    JSON.stringify({ id: 'home', route: '/', root: { id: 'hero-1', part: 'hero' } })
  )
  return root
}

describe('rename of a folder unit', () => {
  it('moves the whole folder, keeps the files beside the entry and updates the page', async () => {
    /** Project folder. */
    const root = seed()
    /** Rename result. */
    const result = await renameAddress(root, 'part:hero', 'part:banner')
    expect(result.ok).toBe(true)
    expect(existsSync(join(root, 'parts/banner/index.tsx'))).toBe(true)
    expect(existsSync(join(root, 'parts/banner/label.ts'))).toBe(true)
    expect(existsSync(join(root, 'parts/hero'))).toBe(false)
    expect(existsSync(join(root, 'parts/banner.tsx'))).toBe(false)
    expect(result.updatedFiles).toContain('parts/banner/index.tsx')
    expect(readFileSync(join(root, 'pages/home.json'), 'utf8')).toContain('"part": "banner"')
    /** Project after the rename. */
    const project = await scanProject(root)
    expect(project.units.has('part:banner')).toBe(true)
    expect(buildGraph(project).problems).toEqual([])
  })

  it('refuses a new id already taken by a folder and changes nothing', async () => {
    /** Project folder. */
    const root = seed()
    put(
      root,
      'parts/banner/index.tsx',
      "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Banner', props: {}, events: [] })\nexport function Banner() { return null }\n"
    )
    /** Refusal. */
    let error: unknown
    try {
      await renameAddress(root, 'part:hero', 'part:banner')
    } catch (caught) {
      error = caught
    }
    expect((error as { readonly code?: string }).code).toBe(HostErrorCode.UNIT_EXISTS)
    expect(existsSync(join(root, 'parts/hero/index.tsx'))).toBe(true)
    expect(readFileSync(join(root, 'pages/home.json'), 'utf8')).toContain('"part":"hero"')
  })
})
