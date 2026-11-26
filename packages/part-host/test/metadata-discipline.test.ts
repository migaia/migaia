/**
 * Unit tests for the metadata-first discipline checks in `@migaia/part-host`: `PART_TOO_LARGE`,
 * `PART_LITERAL_TEXT`, `PART_FETCHES`, `PAGE_TOO_COARSE`, `APP_HANDWRITTEN_UI`,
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

/** Generates a valid TSX part file with `bodyLines` non-blank code lines. */
function makeLargePartSource(bodyLines: number): string {
  const lines = [
    "import { definePart } from '@migaia/part-host'",
    "export default definePart({ component: 'HugePart', props: { label: 'string' }, events: [] })",
    'export function HugePart(props: { label?: string }) {',
    '  let total = 0'
  ]
  for (let i = 0; i < bodyLines; i += 1) {
    lines.push(`  total += ${i}`)
  }
  lines.push('  return <div data-total={total}>{props.label}</div>', '}')
  return lines.join('\n')
}

describe('metadata-first discipline checks', () => {
  it('flags all 7 violation codes on violating fixtures', async () => {
    /**
     * App root with `metadata/` project and hand-written `src/client/console.css` +
     * `src/Extra.tsx`.
     */
    const appRoot = makeFixture({
      'src/client/main.tsx': 'export const boot = true\n',
      'src/server.ts': 'export const srv = true\n',
      'src/client/console.css': '.custom { color: red; }\n',
      'src/ExtraView.tsx': 'export function ExtraView() { return <div /> }\n',
      'metadata/part.project.json': JSON.stringify({ org: 'acme', project: 'bad-app' }),
      'metadata/part.config.ts': 'export default { strictMetadata: true }\n',
      'metadata/messages/app.ts': [
        "import { defineMessages } from '@migaia/part-host'",
        "export default defineMessages({ defaultLocale: 'zh', catalogs: 'messages' })",
        'export const messages = {',
        "  zh: { 'app.title': '标题', 'app.onlyZh': '仅中文', 'app.unused': '未用' },",
        "  en: { 'app.title': 'Title', 'app.unused': 'Unused' }",
        '} as const'
      ].join('\n'),
      'metadata/parts/huge-view/index.tsx': makeLargePartSource(155),
      'metadata/parts/bad-widget/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'BadWidget', props: {}, events: [] })",
        'const frag = "precision mediump float; void main() { gl_FragColor = vec4(1.0); }"',
        'export function BadWidget() {',
        '  void fetch("/api/items")',
        '  return <button title="Click me" data-shader={frag}>Save Changes</button>',
        '}'
      ].join('\n'),
      'metadata/pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'home-root',
          part: 'huge-view',
          props: { label: 'Hardcoded Heading' }
        }
      })
    })

    /** Scanned project inside `appRoot/metadata`. */
    const project = await scanProject(join(appRoot, 'metadata'))
    /** All strict discipline findings. */
    const findings = checkProject(project, { strict: true })
    /** Set of emitted error codes. */
    const codes = new Set(findings.map((f) => f.code))

    expect(codes.has(HostErrorCode.PART_TOO_LARGE)).toBe(true)
    expect(codes.has(HostErrorCode.PART_LITERAL_TEXT)).toBe(true)
    expect(codes.has(HostErrorCode.PART_FETCHES)).toBe(true)
    expect(codes.has(HostErrorCode.PAGE_TOO_COARSE)).toBe(true)
    expect(codes.has(HostErrorCode.APP_HANDWRITTEN_UI)).toBe(true)
    expect(codes.has(HostErrorCode.MESSAGE_KEY_MISSING)).toBe(true)
    expect(codes.has(HostErrorCode.MESSAGE_KEY_UNUSED)).toBe(true)

    // APP_HANDWRITTEN_UI flags both `src/client/console.css`, `src/ExtraView.tsx`, and inline GLSL,
    // while allowing declared bootstrap files (`src/client/main.tsx`, `src/server.ts`).
    const handwrittenPaths = findings
      .filter((f) => f.code === HostErrorCode.APP_HANDWRITTEN_UI)
      .map((f) => f.path)
    expect(handwrittenPaths).toContain('src/client/console.css')
    expect(handwrittenPaths).toContain('src/ExtraView.tsx')
    expect(handwrittenPaths.some((p) => p.includes('bad-widget'))).toBe(true)
    expect(handwrittenPaths).not.toContain('src/client/main.tsx')
    expect(handwrittenPaths).not.toContain('src/server.ts')
  })

  it('clears to 0 findings on a clean metadata-first project', async () => {
    /** Clean app root with thin bootstrap and fine-grained i18n-bound metadata parts. */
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
      'metadata/parts/stack/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'Stack', props: {}, events: [], container: true })",
        'export function Stack(props: { children?: unknown }) {',
        '  return <section className="flex flex-col gap-4">{props.children}</section>',
        '}'
      ].join('\n'),
      'metadata/parts/heading/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'Heading', props: { text: 'string' }, events: [] })",
        'export function Heading(props: { text?: string }) {',
        '  return <h1 className="text-xl font-semibold">{props.text}</h1>',
        '}'
      ].join('\n'),
      'metadata/parts/action-btn/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'ActionBtn', props: { label: 'string' }, events: [] })",
        'export function ActionBtn(props: { label?: string }) {',
        '  return <button type="button" data-slot="button">{props.label}</button>',
        '}'
      ].join('\n'),
      'metadata/pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'home-stack',
          part: 'stack',
          children: [
            { id: 'home-title', part: 'heading', props: { text: { $t: 'app:home.heading' } } },
            { id: 'home-cta', part: 'action-btn', props: { label: { $t: 'home.action' } } },
            { id: 'home-palette', part: 'heading', props: { text: { $t: 'app:paletteTitle' } } }
          ]
        }
      })
    })

    const project = await scanProject(join(appRoot, 'metadata'))
    const findings = checkProject(project, { strict: true })
    expect(findings).toEqual([])
  })
})
