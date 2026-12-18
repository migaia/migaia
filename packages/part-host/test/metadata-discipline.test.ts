/**
 * Unit tests for the strict metadata-first discipline checks in `@migaia/part-host`:
 * `APP_PART_COMPOSES`, `APP_PART_STATE`, `APP_PART_TOO_LARGE` (exact boundaries: 60 lines / 12
 * JSX), `APP_HELPER_UI` (JSX in helpers/hooks & > 80 lines), `APP_PART_TEXT` (message fn & literal
 * text), `PAGE_TOO_COARSE` (including wrapper-chain gaming), `PART_FETCHES`, `APP_HANDWRITTEN_UI`,
 * `MESSAGE_KEY_MISSING`, and `MESSAGE_KEY_UNUSED`.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, HostErrorCode, scanProject } from '../src/index.ts'

/** Temporary fixture directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes a map of relative files inside a fresh temp directory and returns its root path. */
function makeFixture(files: Readonly<Record<string, string>>): string {
  /** Created temp directory. */
  const root = mkdtempSync(join(tmpdir(), 'part-host-discipline-'))
  tempDirs.push(root)
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content, 'utf8')
  }
  return root
}

/** Generates a valid TSX part file with exact non-blank code line count `targetCodeLines`. */
function makePartWithCodeLines(name: string, targetCodeLines: number): string {
  const header = [
    "import { definePart } from '@migaia/part-host'",
    `export default definePart({ component: '${name}', props: { label: 'string' }, events: [], escape: { reason: 'fixture leaf', kind: 'primitive' } })`,
    `export function ${name}(props: { label?: string }) {`,
    '  let total = 0'
  ]
  const footer = ['  return <div data-total={total}>{props.label}</div>', '}']
  // The closing `}` of the footer is not a code line.
  const fillerCount = Math.max(0, targetCodeLines - (header.length + footer.length - 1))
  const filler: string[] = []
  for (let i = 0; i < fillerCount; i += 1) filler.push(`  total += ${i}`)
  return [...header, ...filler, ...footer].join('\n')
}

/** Generates a helper `.ts` file with exact non-blank code line count `targetCodeLines`. */
function makeHelperWithCodeLines(targetCodeLines: number): string {
  const header = [
    "import { defineHelper } from '@migaia/part-host'",
    'export default defineHelper({})',
    'export function compute(seed: number): number {',
    '  let acc = seed'
  ]
  const footer = ['  return acc', '}']
  // The closing `}` of the footer is not a code line.
  const fillerCount = Math.max(0, targetCodeLines - (header.length + footer.length - 1))
  const filler: string[] = []
  for (let i = 0; i < fillerCount; i += 1) filler.push(`  acc += ${i}`)
  return [...header, ...filler, ...footer].join('\n')
}

describe('strict metadata-first discipline checks', () => {
  it('flags exact boundaries for all 6 strict codes plus fetch, handwritten UI, and i18n', async () => {
    /** App root exercising every violation at exact boundary thresholds. */
    const appRoot = makeFixture({
      'src/client/main.tsx': 'export const boot = true\n',
      'src/server.ts': 'export const srv = true\n',
      'src/client/console.css': '.custom { color: red; }\n',
      'metadata/part.project.json': JSON.stringify({ org: 'acme', project: 'bad-app' }),
      'metadata/part.config.ts': 'export default { strictMetadata: true }\n',
      'metadata/messages/app.ts': [
        "import { defineMessages } from '@migaia/part-host'",
        "export default defineMessages({ defaultLocale: 'zh', catalogs: 'messages' })",
        'export const messages = {',
        "  zh: { 'app.title': '标题', 'app.onlyZh': '仅中文', 'app.unused': '未用', 'app.notice': '已复制' },",
        "  en: { 'app.title': 'Title', 'app.unused': 'Unused', 'app.notice': 'Copied' }",
        '} as const'
      ].join('\n'),
      // 61 code lines -> APP_PART_TOO_LARGE
      'metadata/parts/over-lines/index.tsx': makePartWithCodeLines('OverLines', 61),
      // 13 JSX elements -> APP_PART_TOO_LARGE
      'metadata/parts/over-jsx/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'OverJsx', props: {}, events: [] })",
        'export function OverJsx() {',
        '  return <div><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>',
        '}'
      ].join('\n'),
      // 2 library components + useState + tConsole + fetch + inline GLSL
      'metadata/parts/bad-widget/index.tsx': [
        "import { useState } from 'react'",
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'BadWidget', props: {}, events: [] })",
        'const frag = "precision mediump float; void main() { gl_FragColor = vec4(1.0); }"',
        'declare function tConsole(k: string): string',
        'declare const Card: (p: { children?: unknown }) => unknown',
        'declare const Button: (p: { children?: unknown }) => unknown',
        'export function BadWidget() {',
        '  const [x] = useState(0)',
        '  void fetch("/api/items")',
        '  return <Card data-x={x} data-f={frag}><Button>{tConsole("app.title")}</Button></Card>',
        '}'
      ].join('\n'),
      // Wrapper shell part used to test wrapper-node gaming for PAGE_TOO_COARSE
      'metadata/parts/shell-wrap/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'ShellWrap', props: {}, events: [], container: true })",
        'export function ShellWrap(props: { children?: unknown }) {',
        '  return <main>{props.children}</main>',
        '}'
      ].join('\n'),
      // JSX in helpers/ -> APP_HELPER_UI
      'metadata/helpers/bad-jsx.tsx': [
        "import { defineHelper } from '@migaia/part-host'",
        'export default defineHelper({})',
        'export function BadHelper() { return <div /> }'
      ].join('\n'),
      // 81 code lines in helpers/ -> APP_HELPER_UI
      'metadata/helpers/long-helper.ts': makeHelperWithCodeLines(81),
      // Page wrapped through 2 single-child containers down to 1 app part -> PAGE_TOO_COARSE
      'metadata/pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'w1',
          part: 'shell-wrap',
          children: [
            {
              id: 'w2',
              part: 'shell-wrap',
              children: [
                {
                  id: 'view-blob',
                  part: 'over-lines',
                  props: { label: 'Hardcoded Heading' },
                  on: { press: { steps: [{ effect: 'copy', args: { notice: 'app.notice' } }] } }
                }
              ]
            }
          ]
        }
      })
    })

    /** Scanned project inside `appRoot/metadata`. */
    const project = await scanProject(join(appRoot, 'metadata'))
    /** All strict discipline findings. */
    const findings = checkProject(project, { strict: true })
    /** Set of emitted error codes. */
    const codes = new Set(findings.map((f) => f.code))

    expect(codes.has(HostErrorCode.APP_PART_COMPOSES)).toBe(true)
    expect(codes.has(HostErrorCode.APP_PART_STATE)).toBe(true)
    expect(codes.has(HostErrorCode.APP_PART_TOO_LARGE)).toBe(true)
    expect(codes.has(HostErrorCode.APP_HELPER_UI)).toBe(true)
    expect(codes.has(HostErrorCode.APP_PART_TEXT)).toBe(true)
    expect(codes.has(HostErrorCode.PAGE_TOO_COARSE)).toBe(true)
    expect(codes.has(HostErrorCode.PART_FETCHES)).toBe(true)
    expect(codes.has(HostErrorCode.APP_HANDWRITTEN_UI)).toBe(true)
    expect(codes.has(HostErrorCode.MESSAGE_KEY_MISSING)).toBe(true)
    expect(codes.has(HostErrorCode.MESSAGE_KEY_UNUSED)).toBe(true)
    // A key passed to an effect as an argument is in use.
    expect(
      findings.filter((f) => f.code === HostErrorCode.MESSAGE_KEY_UNUSED).map((f) => f.message)
    ).not.toContainEqual(expect.stringContaining('app.notice'))

    // Both 61-line and 13-JSX parts trigger APP_PART_TOO_LARGE.
    const largeParts = findings
      .filter((f) => f.code === HostErrorCode.APP_PART_TOO_LARGE)
      .map((f) => f.address)
    expect(largeParts).toContain('part:over-lines')
    expect(largeParts).toContain('part:over-jsx')

    // Both JSX helper and 81-line helper trigger APP_HELPER_UI.
    const helperPaths = findings
      .filter((f) => f.code === HostErrorCode.APP_HELPER_UI)
      .map((f) => f.path)
    expect(helperPaths).toContain('helpers/bad-jsx.tsx')
    expect(helperPaths).toContain('helpers/long-helper.ts')
  })

  it('clears to 0 findings at exact passing boundaries (60 lines, 12 JSX, 80-line helper, 1 lib comp, $t)', async () => {
    /** Clean app root right at the allowed ceilings. */
    const appRoot = makeFixture({
      'src/client/main.tsx': 'export const boot = true\n',
      'src/server.ts': 'export const srv = true\n',
      'src/generated/app.tsx': 'export function App() { return null }\n',
      'metadata/part.project.json': JSON.stringify({ org: 'acme', project: 'clean-app' }),
      'metadata/part.config.ts': 'export default { strictMetadata: true }\n',
      'metadata/messages/app.ts': [
        "import { defineMessages } from '@migaia/part-host'",
        "export default defineMessages({ defaultLocale: 'zh', catalogs: 'messages' })",
        'export const messages = {',
        "  zh: { 'home.heading': '工作台', 'home.action': '新建', paletteTitle: '组件' },",
        "  en: { 'home.heading': 'Dashboard', 'home.action': 'Create', paletteTitle: 'Palette' }",
        '} as const'
      ].join('\n'),
      // Exactly 80 code lines -> passes APP_HELPER_UI
      'metadata/helpers/math.ts': makeHelperWithCodeLines(80),
      // Exactly 60 code lines -> passes APP_PART_TOO_LARGE
      'metadata/parts/exact-sixty/index.tsx': makePartWithCodeLines('ExactSixty', 60),
      // Exactly 12 JSX elements + 1 library component -> passes APP_PART_TOO_LARGE & APP_PART_COMPOSES
      'metadata/parts/exact-twelve/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'ExactTwelve', props: { label: 'string' }, events: [], escape: { reason: 'fixture leaf', kind: 'primitive' } })",
        'declare const Badge: (p: { children?: unknown }) => unknown',
        'export function ExactTwelve(props: { label?: string }) {',
        '  return <div><Badge>{props.label}</Badge><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>',
        '}'
      ].join('\n'),
      'metadata/parts/stack/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'Stack', props: {}, events: [], container: true, escape: { reason: 'fixture leaf', kind: 'primitive' } })",
        'export function Stack(props: { children?: unknown }) {',
        '  return <section className="flex flex-col gap-4">{props.children}</section>',
        '}'
      ].join('\n'),
      'metadata/pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'home-stack',
          part: 'stack',
          children: [
            { id: 'home-title', part: 'exact-sixty', props: { label: { $t: 'app:home.heading' } } },
            { id: 'home-cta', part: 'exact-twelve', props: { label: { $t: 'home.action' } } },
            {
              id: 'home-palette',
              part: 'exact-twelve',
              props: { label: { $t: 'app:paletteTitle' } }
            }
          ]
        }
      })
    })

    const project = await scanProject(join(appRoot, 'metadata'))
    const findings = checkProject(project, { strict: true })
    expect(findings).toEqual([])
  })

  it('enforces strict checks automatically when part.config.ts declares strictMetadata: true', async () => {
    /**
     * Fixture with `strictMetadata: true` and an oversized app part, checked without `{ strict:
     * true }`.
     */
    const appRoot = makeFixture({
      'metadata/part.project.json': JSON.stringify({ org: 'acme', project: 'strict-flag-app' }),
      'metadata/part.config.ts': 'export default { strictMetadata: true }\n',
      'metadata/parts/too-big/index.tsx': makePartWithCodeLines('TooBig', 61),
      'metadata/pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'n1', part: 'too-big', props: { label: 'Hardcoded Label' } }
      })
    })
    /** Scanned project carrying `config.strictMetadata === true`. */
    const project = await scanProject(join(appRoot, 'metadata'))
    expect(project.config.strictMetadata).toBe(true)

    /** Checking without `options.strict` must still enforce strict checks. */
    const defaultFindings = checkProject(project)
    const defaultCodes = new Set(defaultFindings.map((f) => f.code))
    expect(defaultCodes.has(HostErrorCode.APP_PART_TOO_LARGE)).toBe(true)
    expect(defaultCodes.has(HostErrorCode.APP_PART_TEXT)).toBe(true)

    /** Even explicit `{ strict: false }` from a CLI flag must still honour `strictMetadata: true`. */
    const flagFalseFindings = checkProject(project, { strict: false })
    expect(flagFalseFindings.some((f) => f.code === HostErrorCode.APP_PART_TOO_LARGE)).toBe(true)
  })

  it('does not falsely flag Tailwind className expressions as APP_PART_TEXT while still flagging user-facing props and children', async () => {
    /** Fixture matching console-auth-field className expression vs real literal user-facing text. */
    const appRoot = makeFixture({
      'metadata/part.project.json': JSON.stringify({ org: 'acme', project: 'text-check-app' }),
      'metadata/part.config.ts': 'export default { strictMetadata: true }\n',
      'metadata/parts/clean-field/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'CleanField', props: { label: 'string', className: 'string', secret: 'boolean' }, events: [] })",
        'export function CleanField(p: { label?: string; className?: string; secret?: boolean }) {',
        '  return (',
        "    <div className={p.className ? `mb-3 ${p.className}` : 'mb-3'} data-state={p.secret ? 'masked' : 'plain'}>",
        "      <label>{p.label ?? ''}</label>",
        "      <input type={p.secret ? 'password' : 'text'} />",
        '    </div>',
        '  )',
        '}'
      ].join('\n'),
      'metadata/parts/bad-placeholder/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'BadPlaceholder', props: { edit: 'boolean' }, events: [] })",
        'export function BadPlaceholder(p: { edit?: boolean }) {',
        "  return <input placeholder={p.edit ? 'Edit name' : 'Enter name'} />",
        '}'
      ].join('\n'),
      'metadata/parts/bad-child/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'BadChild', props: { ok: 'boolean' }, events: [] })",
        'export function BadChild(p: { ok?: boolean }) {',
        "  return <div>{p.ok ? 'Saved' : 'Pending'}</div>",
        '}'
      ].join('\n'),
      'metadata/pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'root',
          part: 'clean-field',
          children: [
            { id: 'c1', part: 'bad-placeholder' },
            { id: 'c2', part: 'bad-child' }
          ]
        }
      })
    })
    /** Scanned project verified under strict mode. */
    const project = await scanProject(join(appRoot, 'metadata'))
    /** Emitted `APP_PART_TEXT` findings across the three parts. */
    const textFindings = checkProject(project).filter((f) => f.code === HostErrorCode.APP_PART_TEXT)
    const flaggedAddresses = textFindings.map((f) => f.address)
    expect(flaggedAddresses).not.toContain('part:clean-field')
    expect(flaggedAddresses).toContain('part:bad-placeholder')
    expect(flaggedAddresses).toContain('part:bad-child')
  })
})
