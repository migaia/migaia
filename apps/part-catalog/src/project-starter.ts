/**
 * Initial starter project source tree seeded by `org.createProject`.
 *
 * Emits a valid, zero-problem Tianshu project (models, store, resource, effect, part, page, theme),
 * a Preset-derived `package.json` (`deriveProjectPackageManifest`), split `themes/token.css` +
 * `themes/root.css` (`deriveThemeCssEntries`), and any persisted Org/Workspace governance assets
 * resolved for the project.
 */
import { deriveProjectPackageManifest, deriveThemeCssEntries } from '@migaia/part-host'
import type { IResolvedProjectAssetFile } from './governance.ts'
import type { IProjectRef } from './project-core.ts'
import type { ITreeChangeInput } from './project-tree/index.ts'

/** Shared UTF-8 encoder for starter tree file bytes. */
const ENCODER = new TextEncoder()

/** Encodes a UTF-8 file entry for `ProjectTreeStore.putTree`. */
function treeFile(path: string, content: string): ITreeChangeInput {
  return { path, bytes: ENCODER.encode(content) }
}

/** Built-in dark/light design tokens emitted into `themes/token.css` & `themes/tianshu.ts`. */
const DEFAULT_LIGHT_TOKENS: Readonly<Record<string, string>> = {
  '--bg': 'oklch(0.985 0.004 250)',
  '--surface': 'oklch(1 0 0)',
  '--line-soft': 'oklch(0.92 0.008 255)',
  '--text': 'oklch(0.20 0.02 262)',
  '--text-2': 'oklch(0.42 0.02 262)',
  '--accent': 'oklch(0.66 0.13 75)',
  '--accent-ink': 'oklch(0.99 0.01 85)'
}

/** Built-in dark design tokens emitted into `themes/token.css` & `themes/tianshu.ts`. */
const DEFAULT_DARK_TOKENS: Readonly<Record<string, string>> = {
  '--bg': 'oklch(0.165 0.018 262)',
  '--surface': 'oklch(0.205 0.02 262)',
  '--line-soft': 'oklch(0.26 0.018 262)',
  '--text': 'oklch(0.95 0.008 85)',
  '--text-2': 'oklch(0.76 0.012 262)',
  '--accent': 'oklch(0.83 0.12 85)',
  '--accent-ink': 'oklch(0.22 0.03 85)'
}

/** Default Org security dependency overrides applied to all derived project manifests. */
const DEFAULT_ORG_OVERRIDES = [
  {
    pkg: 'esbuild',
    range: '^0.25.0',
    reason: 'org-security-baseline',
    source: 'org' as const,
    locked: true
  }
] as const

/** Optional scaffold customization accepted by `project.applyScaffold`. */
export type IProjectScaffoldInput = {
  readonly presetId?: string
  readonly projectKind?: 'app' | 'library'
  readonly themeStrategy?: {
    readonly mode?: 'global-style' | 'hybrid' | 'style-hooks'
    readonly entryCss?: 'root.css' | 'main.css'
    readonly tokenCss?: 'token.css'
    readonly importTokensInEntry?: boolean
  }
  readonly private?: boolean
  readonly sideEffects?: boolean | readonly string[]
  readonly repository?: string
  readonly customScripts?: Readonly<Record<string, string>>
  readonly projectOverrides?: Readonly<Record<string, string>>
}

/**
 * Derives `package.json`, `themes/token.css`, and `themes/<entryCss>` for `ref` using the caller's
 * scaffold options while preserving locked Org security overrides.
 */
export function buildScaffoldTreeChanges(
  ref: IProjectRef,
  input: IProjectScaffoldInput
): readonly ITreeChangeInput[] {
  /** Effective theme strategy with safe defaults. */
  const themeStrategy = {
    mode: input.themeStrategy?.mode ?? ('global-style' as const),
    entryCss: input.themeStrategy?.entryCss ?? ('root.css' as const),
    tokenCss: input.themeStrategy?.tokenCss ?? ('token.css' as const),
    importTokensInEntry: input.themeStrategy?.importTokensInEntry ?? true
  }
  /** Converted project-level override rules (`locked: false` so locked Org rules win). */
  const projectOverrideRules =
    input.projectOverrides !== undefined
      ? Object.entries(input.projectOverrides).map(([pkg, range]) => ({
          pkg,
          range,
          reason: 'project-override',
          source: 'project' as const,
          locked: false
        }))
      : undefined
  /** Derived `package.json` manifest preserving locked Org overrides. */
  const pkgResult = deriveProjectPackageManifest({
    packageName: `@${ref.tenant}/${ref.project}`,
    version: '0.1.0',
    projectKind: input.projectKind === 'library' ? 'library' : 'app',
    presetId: input.presetId ?? 'tianshu-web',
    themeStrategy,
    private: input.private ?? input.projectKind !== 'library',
    sideEffects: input.sideEffects ?? ['*.css'],
    ...(input.repository && input.repository.trim().length > 0
      ? { repository: { type: 'git', url: input.repository.trim() } }
      : {}),
    customScripts: {
      sync: 'partom pull',
      ...input.customScripts
    },
    orgOverrides: [...DEFAULT_ORG_OVERRIDES],
    ...(projectOverrideRules !== undefined ? { projectOverrides: projectOverrideRules } : {})
  })
  /** Derived theme stylesheets (`token.css` and `<entryCss>`). */
  const themeCssEntries = deriveThemeCssEntries({
    strategy: themeStrategy,
    tokens: DEFAULT_LIGHT_TOKENS
  })
  /** Tree changes emitted for `ProjectTreeStore.putTree`. */
  const out: ITreeChangeInput[] = [
    treeFile(
      'package.json',
      `${JSON.stringify(
        {
          name: pkgResult.name,
          version: pkgResult.version,
          private: pkgResult.private,
          type: pkgResult.type,
          sideEffects: pkgResult.sideEffects,
          ...(pkgResult.repository ? { repository: pkgResult.repository } : {}),
          ...(pkgResult.license ? { license: pkgResult.license } : {}),
          ...(pkgResult.exports ? { exports: pkgResult.exports } : {}),
          ...(pkgResult.files ? { files: pkgResult.files } : {}),
          engines: pkgResult.engines,
          packageManager: pkgResult.packageManager,
          scripts: pkgResult.scripts,
          dependencies: pkgResult.dependencies,
          devDependencies: pkgResult.devDependencies,
          ...(pkgResult.peerDependencies ? { peerDependencies: pkgResult.peerDependencies } : {}),
          overrides: pkgResult.overrides
        },
        null,
        2
      )}\n`
    )
  ]
  for (const [cssFile, cssContent] of Object.entries(themeCssEntries)) {
    out.push(treeFile(`themes/${cssFile}`, `${cssContent}\n`))
  }
  return out
}

/**
 * Builds a valid starter Tianshu project tree for `ref` using `title`, `preset`, and inherited
 * governance assets.
 */
export function buildStarterTreeChanges(
  ref: IProjectRef,
  title: string,
  preset: string,
  inheritedAssets: readonly IResolvedProjectAssetFile[] = []
): readonly ITreeChangeInput[] {
  /** Theme styling strategy governed by the preset (`token.css` imported by `root.css`). */
  const themeStrategy = {
    mode: 'global-style' as const,
    entryCss: 'root.css' as const,
    tokenCss: 'token.css' as const,
    importTokensInEntry: true
  }
  /** Derived `package.json` manifest from the chosen preset and org security overrides. */
  const pkgResult = deriveProjectPackageManifest({
    packageName: `@${ref.tenant}/${ref.project}`,
    version: '0.1.0',
    projectKind: 'app',
    presetId: preset,
    themeStrategy,
    private: true,
    sideEffects: ['*.css'],
    customScripts: {
      sync: 'partom pull'
    },
    orgOverrides: [
      {
        pkg: 'esbuild',
        range: '^0.25.0',
        reason: 'org-security-baseline',
        source: 'org',
        locked: true
      }
    ]
  })
  /** Derived `token.css` and `root.css` theme stylesheets. */
  const themeCssEntries = deriveThemeCssEntries({
    strategy: themeStrategy,
    tokens: DEFAULT_LIGHT_TOKENS
  })

  /**
   * Ordered map of project-relative paths to UTF-8 content so inherited assets can cleanly override
   * defaults.
   */
  const files = new Map<string, string>()
  files.set(
    'part.project.json',
    `${JSON.stringify(
      { org: ref.tenant, workspace: ref.workspace, project: ref.project, title, preset },
      null,
      2
    )}\n`
  )
  files.set(
    'part.config.ts',
    [
      "import { defineProjectConfig } from '@migaia/part-host'",
      '',
      'export default defineProjectConfig({',
      '  plugins: [',
      "    'shadcn',",
      "    'layout',",
      "    'motion',",
      "    'graphics',",
      "    'router',",
      "    'shell',",
      "    'devtools',",
      "    'context-react'",
      '  ],',
      "  router: 'react-router',",
      "  http: 'xhr'",
      '})',
      ''
    ].join('\n')
  )
  files.set(
    'package.json',
    `${JSON.stringify(
      {
        name: pkgResult.name,
        version: pkgResult.version,
        private: pkgResult.private,
        type: pkgResult.type,
        sideEffects: pkgResult.sideEffects,
        engines: pkgResult.engines,
        packageManager: pkgResult.packageManager,
        scripts: pkgResult.scripts,
        dependencies: pkgResult.dependencies,
        devDependencies: pkgResult.devDependencies,
        ...(pkgResult.peerDependencies ? { peerDependencies: pkgResult.peerDependencies } : {}),
        overrides: pkgResult.overrides
      },
      null,
      2
    )}\n`
  )
  for (const [cssFile, cssContent] of Object.entries(themeCssEntries)) {
    files.set(`themes/${cssFile}`, `${cssContent}\n`)
  }
  files.set(
    'models/item-query.ts',
    `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { search: { type: 'string' }, limit: { type: 'number' } } })\n`
  )
  files.set(
    'models/item-list.ts',
    `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { items: { type: 'array' }, total: { type: 'number' } } })\n`
  )
  files.set(
    'stores/workspace-items.ts',
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initialWorkspaceItems', fields: { search: 'string', count: 'number' } })\nexport const initialWorkspaceItems = { search: '', count: 0 }\n`
  )
  files.set(
    'resources/items-api.ts',
    `import { defineResource } from '@migaia/part-host'\nexport async function listItems() { return { items: [], total: 0 } }\nexport default defineResource({\n  operations: { list: 'listItems' },\n  reads: ['list'],\n  io: { list: { input: 'item-query', output: 'item-list' } }\n})\n`
  )
  files.set(
    'effects/refresh-items.ts',
    `import { defineEffect } from '@migaia/part-host'\nexport async function runRefresh(ctx: any) {\n  const res = await ctx.resources['items-api'].list({ search: ctx.stores['workspace-items'].get().search })\n  ctx.stores['workspace-items'].set({ ...ctx.stores['workspace-items'].get(), count: res.total })\n  return res\n}\nexport default defineEffect({\n  run: 'runRefresh',\n  input: 'item-query',\n  result: 'item-list',\n  reads: ['workspace-items'],\n  writes: ['workspace-items'],\n  resources: ['items-api']\n})\n`
  )
  files.set(
    'parts/hero-card/index.tsx',
    [
      "import { definePart } from '@migaia/part-host'",
      'export default definePart({',
      "  component: 'HeroCard',",
      "  props: { title: 'string', count: 'number' },",
      "  events: ['refresh'],",
      "  eventPayloads: { refresh: 'item-query' }",
      '})',
      'export function HeroCard(props: { title?: string; count?: number; onRefresh?: (detail: { search: string; limit: number }) => void }) {',
      '  return (',
      '    <section style={{ padding: 24, borderRadius: 10, background: "var(--surface)", border: "1px solid var(--line-soft)", color: "var(--text)" }}>',
      '      <h1 style={{ margin: "0 0 8px", fontSize: 22, fontWeight: 600 }}>{props.title}</h1>',
      '      <p style={{ margin: "0 0 16px", fontSize: 14, color: "var(--text-2)" }}>{String(props.count ?? 0)}</p>',
      '      <button type="button" onClick={() => props.onRefresh?.({ search: "", limit: 20 })} style={{ height: 36, padding: "0 14px", borderRadius: 6, background: "var(--accent)", color: "var(--accent-ink)", border: "none", fontWeight: 500, cursor: "pointer" }}>Refresh</button>',
      '    </section>',
      '  )',
      '}',
      ''
    ].join('\n')
  )
  files.set(
    'themes/tianshu.ts',
    [
      "import { defineTheme } from '@migaia/part-host'",
      'export default defineTheme({',
      "  default: 'dark',",
      '  system: true,',
      '  tokens: {',
      `    dark: ${JSON.stringify(DEFAULT_DARK_TOKENS, null, 6)},`,
      `    light: ${JSON.stringify(DEFAULT_LIGHT_TOKENS, null, 6)}`,
      '  }',
      '})',
      ''
    ].join('\n')
  )
  files.set(
    'pages/home.json',
    `${JSON.stringify(
      {
        id: 'home',
        route: '/',
        root: {
          id: 'home-root',
          part: 'shadcn:stack',
          props: { direction: 'column', gap: '4' },
          children: [
            {
              id: 'hero-1',
              part: 'hero-card',
              props: { title },
              bind: { count: { store: 'workspace-items', select: 'count' } },
              on: { refresh: { steps: [{ effect: 'refresh-items' }] } }
            }
          ]
        }
      },
      null,
      2
    )}\n`
  )

  for (const inherited of inheritedAssets) {
    files.set(inherited.path, `${inherited.asset.source.trimEnd()}\n`)
  }

  /** Final encoded tree change list. */
  const out: ITreeChangeInput[] = []
  for (const [path, content] of files) {
    out.push(treeFile(path, content))
  }
  return out
}
