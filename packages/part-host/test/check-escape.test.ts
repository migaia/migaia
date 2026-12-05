/**
 * `partom check --strict` treats every hand-written part as an escape leaf:
 *
 * - The part declares `escape: { reason, kind }`, kind one of `dom-measure`, `third-party`,
 *   `native-render`, `ui-state`, `primitive`.
 * - It composes no other part, maps no data list to JSX (except `native-render`), keeps no business
 *   state (only names listed in `escape.transient`), runs no side effect, stays within 150 lines
 *   per folder and 80 lines per function, and renders no literal text.
 * - A pattern metadata can express is reported with its metadata form in `fix`.
 * - Every called callback prop is a declared event with a payload; every prop has an example.
 * - A part or fragment that only forwards to another one is reported.
 * - A finding is exempted only by a `part.exemptions.json` entry naming a red `it.fails` test of a
 *   generator gap; stale entries and entries over the budget are reported.
 *
 * The parts here come from a library, so the project-part rules (`APP_PART_*`) stay out of the way.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, scanProject, type IFinding } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Folder of the `kit` library inside a fixture project. */
const KIT = '.part/libs/kit'

/** Escape config of a clean `dom-measure` leaf. */
const ESCAPE = "escape: { reason: 'measures its own box', kind: 'dom-measure' }"

/** Writes `files` (relative path to text) into a fresh project with the `kit` library. */
function makeProject(files: Readonly<Record<string, string>>): string {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-host-escape-'))
  roots.push(root)
  /** Files of every fixture: the project, the library and its lock entry. */
  const all: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'app' }),
    [`${KIT}/part.project.json`]: JSON.stringify({ org: 'acme', project: 'kit', library: 'kit' }),
    'part.libs.lock.json': JSON.stringify({
      version: 1,
      libraries: { kit: { path: `./${KIT}`, version: '1.0.0', integrity: 'sha256-k' } }
    }),
    ...files
  }
  for (const [rel, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text, 'utf8')
  }
  return root
}

/**
 * Source of library part `Name`: `config` is the text inside `definePart({ ... })` after the
 * component, `body` the component body.
 */
function partSource(name: string, config: string, body: string, head = ''): string {
  return `import { definePart } from '@migaia/part-host'\n${head}export default definePart({ component: '${name}', ${config} })\nexport function ${name}(props: any) {\n${body}\n}\n`
}

/** Config of a part with one string prop `text`, its example, no events and a clean escape. */
const PLAIN = `props: { text: 'string' }, events: [], examples: [{ text: 'a' }], ${ESCAPE}`

/** Strict findings of the project at `root` whose address names the kit part `id`. */
async function findingsOf(root: string, id: string): Promise<readonly IFinding[]> {
  /** Every strict finding of the project. */
  const all = checkProject(await scanProject(root), { strict: true })
  return all.filter((finding) => finding.address?.endsWith(`:${id}`) === true)
}

/** Codes of `findings`. */
function codes(findings: readonly IFinding[]): readonly (string | undefined)[] {
  return findings.map((finding) => finding.code)
}

describe('strict escape leaves', () => {
  it('accepts a clean escape leaf', async () => {
    const root = makeProject({
      [`${KIT}/parts/swatch/index.tsx`]: partSource(
        'Swatch',
        `props: { color: 'string' }, events: ['pick'], eventPayloads: { pick: 'string' }, examples: [{ color: 'red' }], ${ESCAPE}`,
        '  return <button style={{ background: props.color }} onClick={() => props.onPick(props.color)} />'
      )
    })
    expect(await findingsOf(root, 'swatch')).toEqual([])
  })

  it.each([
    ['no escape', "props: { text: 'string' }, events: [], examples: [{ text: 'a' }]"],
    [
      'an empty reason',
      "props: { text: 'string' }, events: [], examples: [{ text: 'a' }], escape: { reason: '', kind: 'dom-measure' }"
    ],
    [
      'another kind',
      "props: { text: 'string' }, events: [], examples: [{ text: 'a' }], escape: { reason: 'r', kind: 'layout' }"
    ]
  ])('reports a part with %s as PART_ESCAPE_MISSING', async (_name, config) => {
    const root = makeProject({
      [`${KIT}/parts/bare/index.tsx`]: partSource(
        'Bare',
        config,
        '  return <span>{props.text}</span>'
      )
    })
    expect(codes(await findingsOf(root, 'bare'))).toContain('PART_ESCAPE_MISSING')
  })

  it('reports composing another part as PART_COMPOSES_PART', async () => {
    const root = makeProject({
      [`${KIT}/parts/chip/index.tsx`]: partSource(
        'Chip',
        PLAIN,
        '  return <span>{props.text}</span>'
      ),
      [`${KIT}/parts/chip-row/index.tsx`]: partSource(
        'ChipRow',
        PLAIN,
        '  return <div><Chip text={props.text} /></div>',
        "import { Chip } from '../chip/index.tsx'\n"
      )
    })
    expect(codes(await findingsOf(root, 'chip-row'))).toContain('PART_COMPOSES_PART')
  })

  it('reports a data list mapped to JSX as PART_MAPS_LIST, except for native-render', async () => {
    /** Body mapping the `items` prop to list items. */
    const body = '  return <ul>{props.items.map((item: string) => <li key={item}>{item}</li>)}</ul>'
    /** Config with an `items` prop; `kind` varies. */
    const config = (kind: string): string =>
      `props: { items: { type: 'array' } }, events: [], examples: [{ items: ['a'] }], escape: { reason: 'r', kind: '${kind}' }`
    const root = makeProject({
      [`${KIT}/parts/list/index.tsx`]: partSource('List', config('dom-measure'), body),
      [`${KIT}/parts/rows/index.tsx`]: partSource('Rows', config('native-render'), body)
    })
    /** Findings of the mapped list. */
    const list = await findingsOf(root, 'list')
    expect(codes(list)).toContain('PART_MAPS_LIST')
    expect(list.find((finding) => finding.code === 'PART_MAPS_LIST')?.fix?.payload).toMatchObject({
      form: 'template'
    })
    expect(codes(await findingsOf(root, 'rows'))).not.toContain('PART_MAPS_LIST')
  })

  it('accepts a ui-state part keeping its transient open state', async () => {
    /** Body toggling an open flag. */
    const body = [
      '  const [open, setOpen] = useState(false)',
      '  return <button aria-expanded={open} onClick={() => setOpen(!open)} />'
    ].join('\n')
    /** Escape of a part owning UI state. */
    const escape = "escape: { reason: 'r', kind: 'ui-state', transient: ['open'] }"
    const root = makeProject({
      [`${KIT}/parts/toggle/index.tsx`]: partSource(
        'Toggle',
        `props: {}, events: [], examples: [{}], ${escape}`,
        body,
        "import { useState } from 'react'\n"
      )
    })
    expect(await findingsOf(root, 'toggle')).toEqual([])
  })

  it('reports state not listed in escape.transient as PART_BUSINESS_STATE', async () => {
    /** Body holding a hover flag and a selection. */
    const body = [
      '  const [hover, setHover] = useState(false)',
      "  const [selected, setSelected] = useState('')",
      '  return <span data-hover={hover} data-selected={selected} onPointerEnter={() => setHover(true)} onClick={() => setSelected(props.text)} />'
    ].join('\n')
    /** Escape listing only `hover`. */
    const escape = "escape: { reason: 'r', kind: 'dom-measure', transient: ['hover'] }"
    const root = makeProject({
      [`${KIT}/parts/pick/index.tsx`]: partSource(
        'Pick',
        `props: { text: 'string' }, events: [], examples: [{ text: 'a' }], ${escape}`,
        body,
        "import { useState } from 'react'\n"
      )
    })
    /** Business-state findings of the part. */
    const state = (await findingsOf(root, 'pick')).filter(
      (finding) => finding.code === 'PART_BUSINESS_STATE'
    )
    expect(state).toHaveLength(1)
    expect(state[0]?.message).toContain('selected')
  })

  it('reports a store import as PART_SIDE_EFFECT and fetch as PART_FETCHES', async () => {
    const root = makeProject({
      [`${KIT}/stores/cart.ts`]:
        "import { defineStore } from '@migaia/part-host'\nexport const initial = { n: 0 }\nexport default defineStore({ initial: 'initial' })\n",
      [`${KIT}/parts/saver/index.tsx`]: partSource(
        'Saver',
        PLAIN,
        "  return <span onClick={() => { cart.n += 1; void fetch('/save') }}>{props.text}</span>",
        "import * as cart from '../../stores/cart.ts'\n"
      )
    })
    /** Codes of the part's findings. */
    const found = codes(await findingsOf(root, 'saver'))
    expect(found).toContain('PART_SIDE_EFFECT')
    expect(found).toContain('PART_FETCHES')
  })

  it('reports a folder over 150 lines or a function over 80 lines as PART_LEAF_TOO_LARGE', async () => {
    /** 81 statement lines in one function. */
    const long = Array.from({ length: 81 }, (_, i) => `  void ${i}`).join('\n')
    /** A sub-file that pushes the folder over 150 lines. */
    const filler = Array.from({ length: 150 }, (_, i) => `export const v${i} = ${i}`).join('\n')
    const root = makeProject({
      [`${KIT}/parts/long-fn/index.tsx`]: partSource(
        'LongFn',
        PLAIN,
        `${long}\n  return <span>{props.text}</span>`
      ),
      [`${KIT}/parts/big/index.tsx`]: partSource(
        'Big',
        PLAIN,
        '  return <span>{props.text}</span>'
      ),
      [`${KIT}/parts/big/values.ts`]: `${filler}\n`
    })
    expect(codes(await findingsOf(root, 'long-fn'))).toContain('PART_LEAF_TOO_LARGE')
    expect(codes(await findingsOf(root, 'big'))).toContain('PART_LEAF_TOO_LARGE')
  })

  it('reports literal text as PART_LITERAL_TEXT', async () => {
    const root = makeProject({
      [`${KIT}/parts/hello/index.tsx`]: partSource(
        'Hello',
        PLAIN,
        '  return <button aria-label="Close">Save changes</button>'
      )
    })
    expect(codes(await findingsOf(root, 'hello'))).toContain('PART_LITERAL_TEXT')
  })

  it.each([
    [
      'a conditional on a prop',
      '  return <div>{props.text && <span>{props.text}</span>}</div>',
      'when'
    ],
    [
      'a handler with a side effect',
      "  return <button onClick={() => { localStorage.setItem('k', props.text) }} />",
      'on'
    ],
    [
      'a static composition',
      '  return <section><header /><main /><footer /></section>',
      'fragment'
    ],
    [
      'a class branch on a prop',
      "  return <span className={props.text ? 'on' : 'off'} />",
      'states'
    ]
  ])('reports %s as PART_METADATA_PATTERN with its metadata form', async (_name, body, form) => {
    const root = makeProject({
      [`${KIT}/parts/pattern/index.tsx`]: partSource('Pattern', PLAIN, body)
    })
    /** The metadata-pattern finding. */
    const finding = (await findingsOf(root, 'pattern')).find(
      (entry) => entry.code === 'PART_METADATA_PATTERN'
    )
    expect(finding?.fix).toEqual({
      command: 'use-metadata',
      payload: expect.objectContaining({ form })
    })
  })

  it('allows a branch on a transient name', async () => {
    /** Escape listing `hover` as transient. */
    const escape = "escape: { reason: 'r', kind: 'dom-measure', transient: ['hover'] }"
    const root = makeProject({
      [`${KIT}/parts/glow/index.tsx`]: partSource(
        'Glow',
        `props: { text: 'string' }, events: [], examples: [{ text: 'a' }], ${escape}`,
        [
          '  const [hover, setHover] = useState(false)',
          "  return <span className={hover ? 'lit' : 'dim'} onPointerEnter={() => setHover(true)}>{props.text}</span>"
        ].join('\n'),
        "import { useState } from 'react'\n"
      )
    })
    expect(await findingsOf(root, 'glow')).toEqual([])
  })

  it('reports an undeclared callback prop as PART_EVENT_UNDECLARED', async () => {
    const root = makeProject({
      [`${KIT}/parts/clicker/index.tsx`]: partSource(
        'Clicker',
        PLAIN,
        '  return <button onClick={() => props.onTap()}>{props.text}</button>'
      )
    })
    expect(codes(await findingsOf(root, 'clicker'))).toContain('PART_EVENT_UNDECLARED')
  })

  it('reports an event emitted with a value but no declared payload as PART_EVENT_UNDECLARED', async () => {
    const root = makeProject({
      [`${KIT}/parts/tapper/index.tsx`]: partSource(
        'Tapper',
        `props: { text: 'string' }, events: ['tap'], examples: [{ text: 'a' }], ${ESCAPE}`,
        '  return <button onClick={() => props.onTap(props.text)}>{props.text}</button>'
      )
    })
    expect(codes(await findingsOf(root, 'tapper'))).toContain('PART_EVENT_UNDECLARED')
  })

  it('reports a prop without an example as PART_EXAMPLE_MISSING', async () => {
    const root = makeProject({
      [`${KIT}/parts/badge/index.tsx`]: partSource(
        'Badge',
        `props: { text: 'string', tone: 'string' }, events: [], examples: [{ text: 'a' }], ${ESCAPE}`,
        '  return <span data-tone={props.tone}>{props.text}</span>'
      )
    })
    /** The undocumented-prop finding. */
    const finding = (await findingsOf(root, 'badge')).find(
      (entry) => entry.code === 'PART_EXAMPLE_MISSING'
    )
    expect(finding?.message).toContain('tone')
  })

  it('reports a pass-through part and a pass-through fragment as PASS_THROUGH', async () => {
    const root = makeProject({
      [`${KIT}/parts/inner/index.tsx`]: partSource(
        'Inner',
        PLAIN,
        '  return <span>{props.text}</span>'
      ),
      [`${KIT}/parts/outer/index.tsx`]: partSource(
        'Outer',
        PLAIN,
        '  return <Inner {...props} />',
        "import { Inner } from '../inner/index.tsx'\n"
      ),
      'parts/box/index.tsx': partSource('Box', PLAIN, '  return <div>{props.children}</div>'),
      'fragments/relay.json': JSON.stringify({
        id: 'relay',
        props: { text: 'text' },
        root: { id: 'relay-box', part: 'box' }
      })
    })
    expect(codes(await findingsOf(root, 'outer'))).toContain('PASS_THROUGH')
    /** Every strict finding of the project. */
    const all = checkProject(await scanProject(root), { strict: true })
    expect(
      all.some((entry) => entry.code === 'PASS_THROUGH' && entry.address === 'fragment:relay')
    ).toBe(true)
  })
})

describe('generator-gap exemptions', () => {
  /** Kit part with a prop conditional (a PART_METADATA_PATTERN finding). */
  const CONDITIONAL = partSource(
    'Cond',
    PLAIN,
    '  return <div>{props.text && <span>{props.text}</span>}</div>'
  )

  /** Red gap test file text with one `it.fails` title. */
  const GAP_TEST =
    "import { it } from 'vitest'\nit.fails('emits when on a fragment slot', () => { throw new Error('gap') })\n"

  /** Ledger with one entry exempting the conditional. */
  const ledger = (budget: number, test = 'emits when on a fragment slot'): string =>
    JSON.stringify({
      budget,
      entries: [
        {
          gap: 'when-on-slot',
          part: 'kit:cond',
          code: 'PART_METADATA_PATTERN',
          test: `test/gaps.test.ts#${test}`
        }
      ]
    })

  it('silences the finding a valid entry names', async () => {
    const root = makeProject({
      [`${KIT}/parts/cond/index.tsx`]: CONDITIONAL,
      'test/gaps.test.ts': GAP_TEST,
      'part.exemptions.json': ledger(1)
    })
    /** Every strict finding of the project. */
    const all = checkProject(await scanProject(root), { strict: true })
    expect(codes(all)).not.toContain('PART_METADATA_PATTERN')
    expect(codes(all)).not.toContain('EXEMPTION_STALE')
  })

  it('reports an entry whose gap test is no longer it.fails as EXEMPTION_STALE', async () => {
    const root = makeProject({
      [`${KIT}/parts/cond/index.tsx`]: CONDITIONAL,
      'test/gaps.test.ts': GAP_TEST.replace('it.fails(', 'it('),
      'part.exemptions.json': ledger(1)
    })
    expect(codes(checkProject(await scanProject(root), { strict: true }))).toContain(
      'EXEMPTION_STALE'
    )
  })

  it('reports an entry that exempts no finding as EXEMPTION_STALE', async () => {
    const root = makeProject({
      [`${KIT}/parts/cond/index.tsx`]: partSource(
        'Cond',
        PLAIN,
        '  return <span>{props.text}</span>'
      ),
      'test/gaps.test.ts': GAP_TEST,
      'part.exemptions.json': ledger(1)
    })
    expect(codes(checkProject(await scanProject(root), { strict: true }))).toContain(
      'EXEMPTION_STALE'
    )
  })

  it('reports more entries than the budget as EXEMPTION_OVER_BUDGET', async () => {
    const root = makeProject({
      [`${KIT}/parts/cond/index.tsx`]: CONDITIONAL,
      'test/gaps.test.ts': GAP_TEST,
      'part.exemptions.json': ledger(0)
    })
    expect(codes(checkProject(await scanProject(root), { strict: true }))).toContain(
      'EXEMPTION_OVER_BUDGET'
    )
  })
})
