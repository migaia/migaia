import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkDirectoryLocaleTernaries,
  checkProject,
  HostErrorCode,
  MAX_UNIT_CODE_LINES,
  scanProject
} from '../src/index.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  while (temps.length > 0) {
    /** Temporary project root being removed. */
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates an isolated temporary Tianshu project root with `part.project.json`. */
function createTempProject(): string {
  /** Temporary project directory. */
  const dir = mkdtempSync(join(tmpdir(), 'part-host-strict-units-'))
  temps.push(dir)
  writeFileSync(
    join(dir, 'part.project.json'),
    JSON.stringify({ org: 'acme', workspace: 'demo', project: 'strict-check' }),
    'utf8'
  )
  return dir
}

/** Builds a valid effect module body containing `extraLines` executable code lines. */
function buildEffectWithCodeLines(fnName: string, extraLines: number): string {
  const bodyLines: string[] = []
  for (let i = 0; i < extraLines; i += 1) {
    bodyLines.push(`  const v${i} = ${i}`)
  }
  return `import { defineEffect } from '@migaia/part-host'

// Comment lines must not count toward the 150-line ceiling.

export async function ${fnName}(): Promise<number> {
${bodyLines.join('\n')}
  return ${extraLines}
}

export default defineEffect({
  run: '${fnName}',
  reads: [],
  writes: [],
  resources: []
})
`
}

/** Builds a valid derive module body containing `extraLines` executable code lines. */
function buildDeriveWithCodeLines(fnName: string, extraLines: number): string {
  const bodyLines: string[] = []
  for (let i = 0; i < extraLines; i += 1) {
    bodyLines.push(`  const d${i} = ${i}`)
  }
  return `import { defineDerive } from '@migaia/part-host'

export function ${fnName}(): number {
${bodyLines.join('\n')}
  return ${extraLines}
}

export default defineDerive({
  reads: [],
  compute: '${fnName}'
})
`
}

describe('strict project-local part origin and effect/derive discipline checks', () => {
  it('checks project-local parts under parts/ even when they declare library: studio', async () => {
    const root = createTempProject()
    const partDir = join(root, 'parts', 'studio-panel')
    mkdirSync(partDir, { recursive: true })
    writeFileSync(
      join(partDir, 'index.tsx'),
      `import { useState } from 'react'
import { definePart } from '@migaia/part-host'

export function StudioPanel() {
  const [open, setOpen] = useState(false)
  return <button onClick={() => setOpen(!open)}>Open Inspector</button>
}

export default definePart({
  library: 'studio',
  component: 'StudioPanel',
  props: {}
})
`,
      'utf8'
    )

    const project = await scanProject(root)
    const unit = project.units.get('part:studio:studio-panel')
    expect(unit?.origin).toBe('project')

    const findings = checkProject(project, { strict: true })
    const codes = findings.map((f) => f.code)
    expect(codes).toContain(HostErrorCode.APP_PART_STATE)
    expect(codes).toContain(HostErrorCode.APP_PART_TEXT)
  })

  it('flags EFFECT_ACTION_SWITCH on string-action dispatcher effects and allows single-purpose effects', async () => {
    const root = createTempProject()
    const effectsDir = join(root, 'effects')
    mkdirSync(effectsDir, { recursive: true })

    // 1. Switch-based dispatcher effect -> MUST fail EFFECT_ACTION_SWITCH.
    writeFileSync(
      join(effectsDir, 'switch-dispatcher.ts'),
      `import { defineEffect } from '@migaia/part-host'

export async function runSwitchDispatcher(input: { readonly action: string }): Promise<void> {
  switch (input.action) {
    case 'create-workspace':
      return
    case 'delete-workspace':
      return
    default:
      return
  }
}

export default defineEffect({
  run: 'runSwitchDispatcher',
  reads: [],
  writes: [],
  resources: []
})
`,
      'utf8'
    )

    // 2. If/else-if string action dispatcher effect -> MUST fail EFFECT_ACTION_SWITCH.
    writeFileSync(
      join(effectsDir, 'if-dispatcher.ts'),
      `import { defineEffect } from '@migaia/part-host'

export async function runIfDispatcher(action: string): Promise<void> {
  if (action === 'open-modal') {
    return
  }
  if (action === 'close-modal') {
    return
  }
}

export default defineEffect({
  run: 'runIfDispatcher',
  reads: [],
  writes: [],
  resources: []
})
`,
      'utf8'
    )

    // 3. Normal single-purpose effect (checks domain status, not action dispatch) -> MUST pass.
    writeFileSync(
      join(effectsDir, 'publish-order.ts'),
      `import { defineEffect } from '@migaia/part-host'

export async function runPublishOrder(status: string): Promise<string> {
  if (status === 'draft') return 'pending'
  if (status === 'pending') return 'published'
  return status
}

export default defineEffect({
  run: 'runPublishOrder',
  reads: [],
  writes: [],
  resources: []
})
`,
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const switchFindings = findings.filter((f) => f.code === HostErrorCode.EFFECT_ACTION_SWITCH)
    const addresses = switchFindings.map((f) => f.address)
    expect(addresses).toContain('effect:switch-dispatcher')
    expect(addresses).toContain('effect:if-dispatcher')
    expect(addresses).not.toContain('effect:publish-order')
  })

  it('flags UNIT_TOO_LARGE on effects and derives exceeding 150 code lines and passes at <= 150', async () => {
    const root = createTempProject()
    const effectsDir = join(root, 'effects')
    const derivesDir = join(root, 'derives')
    mkdirSync(effectsDir, { recursive: true })
    mkdirSync(derivesDir, { recursive: true })

    // Exactly 150 code lines (8 boilerplate code lines + 142 body lines; closing `}` and `})` lines
    // are not code) -> PASS.
    writeFileSync(
      join(effectsDir, 'exact-limit.ts'),
      buildEffectWithCodeLines('runExactLimit', MAX_UNIT_CODE_LINES - 8),
      'utf8'
    )
    // 151 code lines -> FAIL UNIT_TOO_LARGE.
    writeFileSync(
      join(effectsDir, 'over-limit.ts'),
      buildEffectWithCodeLines('runOverLimit', MAX_UNIT_CODE_LINES - 7),
      'utf8'
    )
    // Derive with <= 150 code lines -> PASS.
    writeFileSync(
      join(derivesDir, 'small-view.ts'),
      buildDeriveWithCodeLines('computeSmallView', 20),
      'utf8'
    )
    // Derive with > 150 code lines -> FAIL UNIT_TOO_LARGE.
    writeFileSync(
      join(derivesDir, 'huge-view.ts'),
      buildDeriveWithCodeLines('computeHugeView', MAX_UNIT_CODE_LINES),
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const tooLarge = findings.filter((f) => f.code === HostErrorCode.UNIT_TOO_LARGE)
    const addresses = tooLarge.map((f) => f.address)
    expect(addresses).toContain('effect:over-limit')
    expect(addresses).toContain('derive:huge-view')
    expect(addresses).not.toContain('effect:exact-limit')
    expect(addresses).not.toContain('derive:small-view')
  })

  it('flags PART_EXAMPLE_MISSING on library parts without examples or with placeholder-only testId examples', async () => {
    const root = createTempProject()
    const libRoot = join(root, 'libs', 'acme-ui')
    mkdirSync(join(libRoot, 'parts', 'no-examples'), { recursive: true })
    mkdirSync(join(libRoot, 'parts', 'placeholder-only'), { recursive: true })
    mkdirSync(join(libRoot, 'parts', 'with-top-examples'), { recursive: true })
    mkdirSync(join(libRoot, 'parts', 'with-editor-examples'), { recursive: true })

    writeFileSync(
      join(libRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'acme-ui', library: 'workspace' }),
      'utf8'
    )
    writeFileSync(
      join(root, 'part.config.ts'),
      `export default { libraries: { 'acme-ui': './libs/acme-ui' } }\n`,
      'utf8'
    )
    writeFileSync(
      join(libRoot, 'parts', 'no-examples', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'
export function NoExamples() { return <div /> }
export default definePart({ component: 'NoExamples', props: { intensity: 'number' }, events: [] })
`,
      'utf8'
    )
    writeFileSync(
      join(libRoot, 'parts', 'placeholder-only', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'
export function PlaceholderOnly() { return <div /> }
export default definePart({
  component: 'PlaceholderOnly',
  props: { intensity: 'number', testId: 'string' },
  events: [],
  examples: [{ testId: 'grain-example' }]
})
`,
      'utf8'
    )
    writeFileSync(
      join(libRoot, 'parts', 'with-top-examples', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'
export function WithTopExamples() { return <div /> }
export default definePart({
  component: 'WithTopExamples',
  props: { intensity: 'number', testId: 'string' },
  events: [],
  examples: [{ intensity: 0.35 }]
})
`,
      'utf8'
    )
    writeFileSync(
      join(libRoot, 'parts', 'with-editor-examples', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'
export function WithEditorExamples() { return <div /> }
export default definePart({
  component: 'WithEditorExamples',
  props: { to: 'string', label: 'string' },
  events: [],
  editor: { examples: [{ to: '/orders', label: 'Orders' }] }
})
`,
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const missing = findings.filter((f) => f.code === HostErrorCode.PART_EXAMPLE_MISSING)
    // Placeholder-only examples are reported once; examples that leave a prop out are reported too.
    expect(missing.map((f) => f.address).sort()).toEqual([
      'part:acme-ui:no-examples',
      'part:acme-ui:placeholder-only',
      'part:acme-ui:with-top-examples'
    ])
    expect(missing[0]?.level).toBe('warning')
  })

  it('flags UI_JARGON on forbidden terms, paths/globs, zh 租户, and untranslated English while passing clean copy', async () => {
    const root = createTempProject()
    mkdirSync(join(root, 'messages'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })
    mkdirSync(join(root, 'parts', 'box'), { recursive: true })
    writeFileSync(
      join(root, 'parts', 'box', 'index.tsx'),
      `import { definePart, type IRootProps } from '@migaia/part-host'
export function Box(props: { readonly title?: string } & IRootProps) { return <div {...(props.attrs as object)}>{props.title}</div> }
export default definePart({ component: 'Box', props: { title: 'string' }, events: [] })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'messages', 'app.ts'),
      `import { defineMessages } from '@migaia/part-host'
export const catalogs = {
  zh: {
    cleanOk: '在 Tianshu 中使用 React 与 Agent 编辑 {count} 个 Demo 项目',
    cleanRouterBrand: '切换到 TanStack 路由',
    badDefine: '通过 definePart 定义组件',
    badTenant: '切换当前租户',
    badGlob: '编辑 config.{ts,json,yaml} 文件',
    badPath: '读取 src/main.ts 路径',
    badEnglish: '查看 Local 状态与 Preset 配置',
    badParen: '数据模型 (Model)',
    badTemplate: \`检查 \${'Store'} 状态\`,
    badFn: (n: number) => \`切换租户 \${n}\`,
    cliHelpCommand: '运行 partom link 绑定 .partom/config.ts'
  },
  en: {
    cleanOk: 'Edit {count} Demo projects with React and Agent in Tianshu',
    cleanRouterBrand: 'Switch to TanStack Router',
    badDefine: 'Author components cleanly',
    badTenant: 'Switch current tenant',
    badGlob: 'Zero hand CSS layout',
    badPath: 'Set contentClassName on card',
    badEnglish: 'Edit literal prop name',
    badParen: 'Data model',
    badTemplate: \`Inspect unit details\`,
    badFn: (n: number) => \`Add + aria attribute \${n}\`,
    cliHelpCommand: 'Run partom link to connect your folder'
  }
} as const
export default defineMessages({ catalogs: 'catalogs', defaultLocale: 'zh' })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'r',
          part: 'box',
          props: { title: 'Check semver digest in catalog' }
        }
      }),
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const jargon = findings.filter((f) => f.code === HostErrorCode.UI_JARGON)
    const msgs = jargon.map((f) => f.message)
    expect(msgs.some((m) => m.includes('zh.badDefine') && m.includes('definePart'))).toBe(true)
    expect(msgs.some((m) => m.includes('zh.badTenant') && m.includes('租户'))).toBe(true)
    expect(msgs.some((m) => m.includes('zh.badGlob') && m.includes('{ts,json,yaml}'))).toBe(true)
    expect(msgs.some((m) => m.includes('zh.badPath') && m.includes('src/main.ts'))).toBe(true)
    expect(msgs.some((m) => m.includes('zh.badEnglish') && m.includes('Local'))).toBe(true)
    expect(msgs.some((m) => m.includes('zh.badParen') && m.includes('(Model)'))).toBe(true)
    expect(msgs.some((m) => m.includes('zh.badTemplate') && m.includes('Store'))).toBe(true)
    expect(msgs.some((m) => m.includes('zh.badFn') && m.includes('租户'))).toBe(true)
    expect(msgs.some((m) => m.includes('en.badTenant') && m.includes('tenant'))).toBe(true)
    expect(msgs.some((m) => m.includes('en.badGlob') && m.includes('Zero hand CSS'))).toBe(true)
    expect(msgs.some((m) => m.includes('en.badPath') && m.includes('contentClassName'))).toBe(true)
    expect(msgs.some((m) => m.includes('en.badEnglish') && m.includes('literal'))).toBe(true)
    expect(msgs.some((m) => m.includes('en.badTemplate') && m.includes('Inspect unit'))).toBe(true)
    expect(msgs.some((m) => m.includes('en.badFn') && m.includes('+ aria'))).toBe(true)
    expect(msgs.some((m) => m.includes('page "home"') && m.includes('semver'))).toBe(true)
    expect(msgs.some((m) => m.includes('cleanOk'))).toBe(false)
    // A router library's own name is a brand, not jargon.
    expect(msgs.some((m) => m.includes('cleanRouterBrand'))).toBe(false)
    expect(msgs.some((m) => m.includes('cliHelpCommand'))).toBe(false)
  })

  it('flags THEME_RAW_CSS on EVERY non-variant theme class regardless of name while allowing registered part variants', async () => {
    const root = createTempProject()
    mkdirSync(join(root, 'parts', 'surface-card'), { recursive: true })
    mkdirSync(join(root, 'themes'), { recursive: true })
    writeFileSync(
      join(root, 'parts', 'surface-card', 'index.tsx'),
      `import { definePart, type IRootProps } from '@migaia/part-host'
export function SurfaceCard(props: IRootProps) { return <div {...(props.attrs as object)} /> }
export default definePart({ component: 'SurfaceCard', props: {}, events: [] })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'themes', 'bad-theme.ts'),
      `import { defineTheme } from '@migaia/part-host'
export default defineTheme({
  default: 'dark',
  tokens: {
    dark: { '--bg': '#111' },
    light: { '--bg': '#fff' }
  },
  classes: {
    'surface-card--compact': { display: 'flex', padding: '8px' },
    'surface-card[data-variant="elevated"]': { padding: '16px' },
    'console-header': { padding: '12px' },
    'member-row': { gap: '8px' },
    'map-grid canvas': { width: '100%' },
    'surface-card--forced': { display: 'grid !important' }
  }
})
`,
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const rawCss = findings.filter((f) => f.code === HostErrorCode.THEME_RAW_CSS)
    const msgs = rawCss.map((f) => f.message)
    expect(msgs.some((m) => m.includes('descendant selector "map-grid canvas"'))).toBe(true)
    expect(msgs.some((m) => m.includes('uses !important'))).toBe(true)
    expect(msgs.some((m) => m.includes('non-variant class "console-header"'))).toBe(true)
    expect(msgs.some((m) => m.includes('non-variant class "member-row"'))).toBe(true)
    expect(msgs.some((m) => m.includes('surface-card--compact'))).toBe(false)
    expect(msgs.some((m) => m.includes('surface-card[data-variant="elevated"]'))).toBe(false)
  })

  it('flags APP_SRC_HANDWRITTEN_LOGIC on dev-reload.ts, client-sync.ts, and hand-wired src/client/main.tsx while passing thin main.tsx', async () => {
    const appRoot = mkdtempSync(join(tmpdir(), 'part-host-app-src-'))
    temps.push(appRoot)
    const metaRoot = join(appRoot, 'metadata')
    mkdirSync(metaRoot, { recursive: true })
    writeFileSync(
      join(metaRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', workspace: 'demo', project: 'app-src-check' }),
      'utf8'
    )
    mkdirSync(join(appRoot, 'src', 'client'), { recursive: true })
    mkdirSync(join(appRoot, 'src', 'generated'), { recursive: true })

    // Allowed exact server/bootstrap files -> MUST pass.
    writeFileSync(join(appRoot, 'src', 'main.ts'), 'export const ok = true\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'server.ts'), 'export const srv = true\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'relay.ts'), 'export const rel = true\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'text.ts'), 'export const txt = true\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'error-code.ts'), 'export const ec = true\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'catalog-workspace.ts'), 'export const cw = true\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'app-client.ts'), 'export const ac = true\n', 'utf8')
    writeFileSync(
      join(appRoot, 'src', 'client', 'router-init.ts'),
      'export const r = true\n',
      'utf8'
    )
    writeFileSync(join(appRoot, 'src', 'generated', 'wiring.ts'), 'export const g = true\n', 'utf8')
    writeFileSync(
      join(appRoot, 'src', 'client', 'main.tsx'),
      `import { createRoot } from 'react-dom/client'
import { ROUTER_RUNTIME_READY } from './router-init.ts'
import { App } from '../generated/app.tsx'
import { ROOT_ID } from '../text.ts'
void ROUTER_RUNTIME_READY
const el = document.getElementById(ROOT_ID)
if (el !== null) createRoot(el).render(<App />)
`,
      'utf8'
    )

    // Disallowed hand-written modules (including retired app-local codegen-*.ts drivers) -> MUST fail.
    writeFileSync(join(appRoot, 'src', 'codegen-console.ts'), 'export const cg = true\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'codegen-studio.ts'), 'export const cs = true\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'codegen-session.ts'), 'export const ce = true\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'client-sync.ts'), 'export function sync() {}\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'dev-reload.ts'), 'export function reload() {}\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'server-extra.ts'), 'export function extra() {}\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'codegen-hack.ts'), 'export function hack() {}\n', 'utf8')
    writeFileSync(join(appRoot, 'src', 'compile-css.ts'), 'export function css() {}\n', 'utf8')
    writeFileSync(
      join(appRoot, 'src', 'client', 'shortcuts.ts'),
      'export function keys() {}\n',
      'utf8'
    )

    const project = await scanProject(metaRoot)
    const findings = checkProject(project, { strict: true, appRoot })
    const logic = findings.filter((f) => f.code === HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC)
    expect(logic.map((f) => f.path).sort()).toEqual([
      'src/client-sync.ts',
      'src/client/shortcuts.ts',
      'src/codegen-console.ts',
      'src/codegen-hack.ts',
      'src/codegen-session.ts',
      'src/codegen-studio.ts',
      'src/compile-css.ts',
      'src/dev-reload.ts',
      'src/server-extra.ts'
    ])

    // Hand-wired src/client/main.tsx importing metadata helpers + fetch -> MUST fail!
    writeFileSync(
      join(appRoot, 'src', 'client', 'main.tsx'),
      `import { createRoot } from 'react-dom/client'
import { startConsoleClientSync } from '../../metadata/helpers/client-sync-boot.ts'
import { App } from '../generated/app.tsx'
startConsoleClientSync()
void fetch('/api/health')
createRoot(document.body).render(<App />)
`,
      'utf8'
    )
    const findings2 = checkProject(project, { strict: true, appRoot })
    const mainFindings = findings2.filter(
      (f) => f.code === HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC && f.path === 'src/client/main.tsx'
    )
    expect(
      mainFindings.some((f) => f.message.includes('metadata/helpers/client-sync-boot.ts'))
    ).toBe(true)
    expect(mainFindings.some((f) => f.message.includes('bootstrap calls "fetch"'))).toBe(true)
  })

  it('flags LOCALE_TERNARY_TEXT on locale === zh/en text ternaries while allowing BCP-47 lang tags', async () => {
    const root = createTempProject()
    mkdirSync(join(root, 'derives'), { recursive: true })
    mkdirSync(join(root, 'effects'), { recursive: true })
    writeFileSync(
      join(root, 'derives', 'bad-label.ts'),
      `import { defineDerive } from '@migaia/part-host'
export function computeBadLabel(locale: string): string {
  return locale === 'zh' ? '保存设置' : 'Save settings'
}
export default defineDerive({ reads: [], compute: 'computeBadLabel' })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'effects', 'ok-lang-tag.ts'),
      `import { defineEffect } from '@migaia/part-host'
export async function syncLangTag(locale: string): Promise<string> {
  return locale === 'zh' ? 'zh-CN' : 'en'
}
export default defineEffect({ run: 'syncLangTag', reads: [], writes: [], resources: [] })
`,
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const ternaries = findings.filter((f) => f.code === HostErrorCode.LOCALE_TERNARY_TEXT)
    expect(ternaries.map((f) => f.address)).toEqual(['derive:bad-label'])
    expect(ternaries[0]?.message).toContain('保存设置')

    // Standalone plugin parts directory scan via checkDirectoryLocaleTernaries.
    const pluginPartsDir = mkdtempSync(join(tmpdir(), 'part-host-plugin-locale-'))
    temps.push(pluginPartsDir)
    writeFileSync(
      join(pluginPartsDir, 'toolbar.tsx'),
      `export function Toolbar(props: { readonly locale: string }) {
  return <button>{props.locale === 'zh' ? '发布' : 'Publish'}</button>
}
`,
      'utf8'
    )
    const pluginFindings = checkDirectoryLocaleTernaries(pluginPartsDir)
    expect(pluginFindings.length).toBe(1)
    expect(pluginFindings[0]?.code).toBe(HostErrorCode.LOCALE_TERNARY_TEXT)
    expect(pluginFindings[0]?.path).toBe('toolbar.tsx')

    // Also catches `isZh` alias and arbitrary bilingual Han/Latin conditionals.
    writeFileSync(
      join(pluginPartsDir, 'alias-part.tsx'),
      `export function AliasPart(props: { readonly locale: string }) {
  const isZh = props.locale === 'zh'
  return <span>{isZh ? '偏好设置' : 'Preferences'}</span>
}
`,
      'utf8'
    )
    const aliasFindings = checkDirectoryLocaleTernaries(pluginPartsDir)
    expect(aliasFindings.map((f) => f.path).sort()).toEqual(['alias-part.tsx', 'toolbar.tsx'])
  })

  it('flags INLINE_STYLE_LAYOUT on page and layout metadata setting layout/color/spacing style props', async () => {
    const root = createTempProject()
    mkdirSync(join(root, 'pages'), { recursive: true })
    mkdirSync(join(root, 'layouts'), { recursive: true })
    mkdirSync(join(root, 'parts', 'box'), { recursive: true })
    writeFileSync(
      join(root, 'parts', 'box', 'index.tsx'),
      `import { definePart, type IRootProps } from '@migaia/part-host'
export function Box(props: IRootProps) { return <div {...(props.attrs as object)} /> }
export default definePart({ component: 'Box', props: {}, events: [] })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'main-box',
          part: 'box',
          style: { display: 'grid', gridTemplateColumns: '1fr 280px', padding: '16px' }
        }
      }),
      'utf8'
    )
    writeFileSync(
      join(root, 'layouts', 'shell.ts'),
      `import { defineLayout } from '@migaia/part-host'
export default defineLayout({
  style: { background: '#111', gap: '12px' },
  root: {
    id: 'layout-root',
    part: 'box',
    style: { position: 'relative', border: '1px solid #333' }
  }
})
`,
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const inlineStyle = findings.filter((f) => f.code === HostErrorCode.INLINE_STYLE_LAYOUT)
    const addrs = inlineStyle.map((f) => f.address).sort()
    expect(addrs).toEqual(['layout:shell', 'layout:shell/layout-root', 'node:home/main-box'])
  })
})
