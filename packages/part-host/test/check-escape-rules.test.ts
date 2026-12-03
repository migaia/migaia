/**
 * Precision of the escape-leaf rules, checked through `checkEscapeLeaves` directly:
 *
 * - Merging a class with a default (`props.className ?? ''`, `props.className || ''`) is not a style
 *   branch; `props.active && 'on'` is;
 * - Text inside a template literal of a user-facing attribute is literal text;
 * - A component the part renders from a `.tsx` module outside its folder is part of the leaf, and so
 *   is every `.tsx` module that one renders from.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/**
 * Codes the rules report for one library part whose component returns `jsx`. `head` goes before the
 * part's imports; `extra` adds files under the library root.
 */
async function codesFor(
  jsx: string,
  head = '',
  extra: Readonly<Record<string, string>> = {}
): Promise<readonly (string | undefined)[]> {
  /** Fresh project root with library `kit`. */
  const root = mkdtempSync(join(tmpdir(), 'part-host-escape-rules-'))
  roots.push(root)
  /** Fixture files. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'app' }),
    '.part/libs/kit/part.project.json': JSON.stringify({
      org: 'acme',
      project: 'kit',
      library: 'kit'
    }),
    'part.libs.lock.json': JSON.stringify({
      version: 1,
      libraries: { kit: { path: './.part/libs/kit', version: '1.0.0', integrity: 'sha256-k' } }
    }),
    '.part/libs/kit/parts/probe/index.tsx': `${head}import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Probe', props: { className: 'string', active: 'boolean', label: 'string' }, events: [], examples: [{ className: 'a', active: true, label: 'b' }], escape: { reason: 'r', kind: 'dom-measure' } })\nexport function Probe(props: any) {\n  return ${jsx}\n}\n`
  }
  for (const [rel, text] of Object.entries(extra)) files[`.part/libs/kit/${rel}`] = text
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text, 'utf8')
  }
  /** Findings of the probe part. */
  const findings: IFinding[] = []
  checkEscapeLeaves(await scanProject(root), findings)
  return findings.filter((finding) => finding.address === 'part:kit:probe').map((f) => f.code)
}

describe('escape-leaf rule precision', () => {
  it.each([
    ["`box ${props.className ?? ''}`"],
    ["`box ${props.className || ''}`"],
    ["props.className ?? 'box'"]
  ])('does not report a class merged with a default: %s', async (value) => {
    expect(await codesFor(`<div className={${value}} />`)).not.toContain('PART_METADATA_PATTERN')
  })

  it('reports a class switched on by a prop', async () => {
    expect(await codesFor("<div className={`box ${props.active && 'on'}`} />")).toContain(
      'PART_METADATA_PATTERN'
    )
  })

  it('reports text inside a template literal of a user-facing attribute', async () => {
    expect(await codesFor('<div aria-label={`Resize ${props.label}`} />')).toContain(
      'PART_LITERAL_TEXT'
    )
  })

  it('reports a prop conditional whose JSX branch is in parentheses', async () => {
    expect(
      await codesFor('<div>{props.label ? (<span>{props.label}</span>) : null}</div>')
    ).toContain('PART_METADATA_PATTERN')
  })

  it('reports text in a template literal used as a fallback of a user-facing attribute', async () => {
    expect(
      await codesFor('<div aria-label={props.label ?? `Resize ${props.className}`} />')
    ).toContain('PART_LITERAL_TEXT')
  })

  it('checks a component the part renders from a module outside its folder', async () => {
    const codes = await codesFor(
      '<Shell items={[]} />',
      "import { Shell } from '../../components/shell.tsx'\n",
      {
        'components/shell.tsx':
          'export function Shell(props: any) {\n  return <ul>{props.items.map((item: string) => <li key={item}>{item}</li>)}<li>Hello</li></ul>\n}\n'
      }
    )
    expect(codes).toContain('PART_MAPS_LIST')
    expect(codes).toContain('PART_LITERAL_TEXT')
  })

  it('follows such modules through the modules they render from', async () => {
    const codes = await codesFor(
      '<Shell />',
      "import { Shell } from '../../components/shell.tsx'\n",
      {
        'components/shell.tsx':
          "import { Rows } from './rows.tsx'\nexport function Shell() {\n  return <Rows items={[]} />\n}\n",
        'components/rows.tsx':
          'export function Rows(props: any) {\n  return <ul>{props.items.map((item: string) => <li key={item}>{item}</li>)}</ul>\n}\n'
      }
    )
    expect(codes).toContain('PART_MAPS_LIST')
  })

  it('does not follow a type-only import', async () => {
    const codes = await codesFor(
      '<div />',
      "import type { IShell } from '../../components/shell.tsx'\n",
      {
        'components/shell.tsx':
          'export type IShell = {}\nexport function Shell(props: any) {\n  return <ul>{props.items.map((item: string) => <li key={item}>{item}</li>)}</ul>\n}\n'
      }
    )
    expect(codes).not.toContain('PART_MAPS_LIST')
  })
})
