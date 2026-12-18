/**
 * Initial starter project source tree seeded by `org.createProject`.
 *
 * Emits a valid, zero-problem Tianshu project (models, store, resource, effect, part, page, theme),
 * a Preset-derived `package.json` (`deriveProjectPackageManifest`), split `themes/token.css` +
 * `themes/root.css` (`deriveThemeCssEntries`), and any persisted Org/Workspace governance assets
 * resolved for the project.
 */
import {
  deriveProjectPackageManifest,
  deriveThemeCssEntries,
  STARTER_PLUGINS,
  starterConfigSource,
  THEME_SAMPLE_PATH,
  themeSampleNodes,
  themeSampleSource,
  type ThemeStrategyMode
} from '@migaia/part-host'
import type { IResolvedProjectAssetFile } from './governance.ts'
import {
  GIT_INCLUDE_SCRIPT,
  renderGitConfig,
  renderBunfig,
  renderNpmrc,
  type IProjectGitSetting,
  type IProjectRegistry
} from './project-config-files.ts'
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

/** Default Org overrides (empty; no hardcoded `esbuild` override). */
const DEFAULT_ORG_OVERRIDES = [] as const

/**
 * Package managers a new project may pin. Each pins the version the platform is tested with and
 * names its `engines` key; the console's wizard offers exactly these ids.
 */
export const ProjectPackageManager = {
  pnpm: { pin: 'pnpm@12.11.2', engine: '>=12.11.2' },
  npm: { pin: 'npm@11.13.0', engine: '>=11.13.0' },
  bun: { pin: 'bun@1.4.5', engine: '>=1.4.5' },
  aube: { pin: 'aube@1.21.0', engine: '>=1.21.0' }
} as const

export type ProjectPackageManager = keyof typeof ProjectPackageManager

/** Whether `value` names a package manager a new project may pin. */
export function isProjectPackageManager(value: unknown): value is ProjectPackageManager {
  return typeof value === 'string' && Object.hasOwn(ProjectPackageManager, value)
}

/** Node engine every new project requires, whatever its package manager. */
export const NODE_ENGINE = '>=22.0.0'

/** Oxlint and oxfmt versions written as dev dependencies; the platform's own lint and format. */
const TOOL_VERSIONS = { oxlint: '^1.77.0', oxfmt: '^0.79.0', tsgolint: '^7.0.2009' } as const

/**
 * `typecheck` script when oxlint type-checks the project: `--type-check` reports the TypeScript
 * compiler's diagnostics and needs type-aware linting, which runs through tsgolint.
 */
const OXLINT_TYPECHECK = 'oxlint --type-aware --type-check'

/** `.oxlintrc.json` of a new project: TypeScript and React plugins, correctness rules as errors. */
const OXLINT_CONFIG = {
  $schema: './node_modules/oxlint/configuration_schema.json',
  plugins: ['typescript', 'react', 'oxc'],
  categories: { correctness: 'error' }
} as const

/** `.oxfmtrc.json` of a new project, in the platform's own code style. */
const OXFMT_CONFIG = {
  $schema: './node_modules/oxfmt/configuration_schema.json',
  ignorePatterns: ['**/dist/**', '**/node_modules/**'],
  semi: false,
  trailingComma: 'none',
  singleQuote: true,
  endOfLine: 'lf'
} as const

/** Compiler options of a new project's `tsconfig.json`: bundler resolution, real `.ts` specifiers. */
const TSCONFIG_OPTIONS = {
  target: 'ES2022',
  lib: ['ES2022', 'DOM', 'DOM.Iterable'],
  module: 'ESNext',
  moduleResolution: 'bundler',
  jsx: 'react-jsx',
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  allowImportingTsExtensions: true,
  isolatedModules: true
} as const

/** Optional scaffold customization accepted by `project.applyScaffold`. */
export type IProjectScaffoldInput = {
  readonly presetId?: string
  /** Light color variables of the project's saved preset, laid over the default tokens. */
  readonly lightVars?: Readonly<Record<string, string>>
  /** Plugins the project enables; their dependencies go into `package.json`. */
  readonly plugins?: readonly string[]
  readonly packageScope?: string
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
  /** Package manager pinned in `package.json`; pnpm when left out. */
  readonly packageManager?: ProjectPackageManager
  /** Whether the project lints with oxlint; true when left out. */
  readonly lint?: boolean
  /** Whether the project formats; true when left out. */
  readonly format?: boolean
  /** Formatter when `format` is on: oxfmt, or for a bun project bun's built-in `bun fmt`. */
  readonly formatter?: 'oxfmt' | 'bun'
  /** Type checker of the `typecheck` script: tsc, or for a bun project `bun check`. */
  readonly typeChecker?: 'tsc' | 'bun' | 'oxlint'
  /** Package registries written to `.npmrc`. */
  readonly registries?: readonly IProjectRegistry[]
  /** Git settings written to `.gitconfig`, which a `prepare` script includes. */
  readonly gitConfig?: readonly IProjectGitSetting[]
  /**
   * Path aliases of `tsconfig.json`, pattern to target (`{ '@/*': './*' }`); part-host resolves
   * project imports through them in dev, build, checks and eject.
   */
  readonly pathAliases?: Readonly<Record<string, string>>
  /**
   * Set when the project is a package of a monorepo workspace: the workspace's npm scope and git
   * repository. The package then leaves the package manager, the tool dependencies and the root
   * config files to the workspace root, and its repository points at `packages/<project>`.
   */
  readonly monorepo?: { readonly scope: string; readonly repository?: string }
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
  /** Pinned package manager. */
  const manager = input.packageManager ?? 'pnpm'
  /** Whether the project is a package whose root files live in its monorepo workspace. */
  const inMonorepo = input.monorepo !== undefined
  /** Chosen lint, format and type-check tools. */
  const tools: IProjectTools = {
    lint: input.lint ?? true,
    format: input.format ?? true,
    bunFormat: input.formatter === 'bun',
    bunCheck: input.typeChecker === 'bun',
    oxlintCheck: input.typeChecker === 'oxlint',
    bunConfig: manager === 'bun',
    gitInclude: !inMonorepo && (input.gitConfig?.length ?? 0) > 0
  }
  /** Repository of the manifest: the workspace's, at the package folder, in a monorepo. */
  const repository = repositoryOf(ref, input)
  /** Derived `package.json` manifest using published semver versions and user-chosen scope. */
  const pkgResult = deriveProjectPackageManifest({
    packageName: packageNameOf(ref, input),
    version: '0.1.0',
    projectKind: input.projectKind === 'library' ? 'library' : 'app',
    presetId: input.presetId ?? 'admin',
    plugins: input.plugins ?? [],
    themeStrategy,
    private: input.private ?? input.projectKind !== 'library',
    sideEffects: input.sideEffects ?? ['*.css'],
    ...(repository !== undefined ? { repository } : {}),
    customScripts: {
      sync: 'partom pull',
      ...input.customScripts
    },
    packageManager: ProjectPackageManager[manager].pin,
    engines: inMonorepo
      ? { node: NODE_ENGINE }
      : { node: NODE_ENGINE, [manager]: ProjectPackageManager[manager].engine },
    extraDevDependencies: inMonorepo ? {} : toolDevDependencies(tools),
    orgOverrides: [...DEFAULT_ORG_OVERRIDES],
    ...(projectOverrideRules !== undefined ? { projectOverrides: projectOverrideRules } : {})
  })
  /** Derived theme stylesheets (`token.css` and `<entryCss>`). */
  const themeCssEntries = deriveThemeCssEntries({
    strategy: themeStrategy,
    tokens: { ...DEFAULT_LIGHT_TOKENS, ...input.lightVars }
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
          ...(inMonorepo ? {} : { packageManager: pkgResult.packageManager }),
          scripts: toolScripts(pkgResult.scripts, tools),
          dependencies: pkgResult.dependencies,
          devDependencies: pkgResult.devDependencies,
          ...(pkgResult.peerDependencies ? { peerDependencies: pkgResult.peerDependencies } : {}),
          overrides: pkgResult.overrides
        },
        null,
        2
      )}\n`
    ),
    jsonFile('tsconfig.json', {
      compilerOptions: {
        ...TSCONFIG_OPTIONS,
        ...(input.pathAliases !== undefined && Object.keys(input.pathAliases).length > 0
          ? { paths: aliasPaths(input.pathAliases) }
          : {})
      },
      exclude: ['node_modules', 'dist']
    })
  ]
  if (!inMonorepo) out.push(...rootConfigFiles(tools, input))
  for (const [cssFile, cssContent] of Object.entries(themeCssEntries)) {
    out.push(treeFile(`themes/${cssFile}`, `${cssContent}\n`))
  }
  return out
}

/** Path of the page the starters open on. */
export const STARTER_HOME_PATH = 'pages/home.json'

/**
 * Sample card written in theme `mode` and the home page `home` (its JSON text) with the card placed
 * at its end. Nothing when the page has no list of nodes to add to.
 */
export function buildThemeSampleChanges(
  mode: ThemeStrategyMode,
  home: string
): readonly ITreeChangeInput[] {
  /** Parsed page. */
  const page = JSON.parse(home) as {
    readonly root?: Readonly<Record<string, unknown>> & { readonly children?: unknown }
  }
  if (!Array.isArray(page.root?.children)) return []
  return [
    treeFile(THEME_SAMPLE_PATH, themeSampleSource(mode)),
    jsonFile(STARTER_HOME_PATH, {
      ...page,
      root: { ...page.root, children: [...page.root.children, ...themeSampleNodes(mode)] }
    })
  ]
}

/**
 * Package name of the project: `@<workspace scope>/<project>` in a monorepo; else the project's own
 * scope when it names one, or its id alone, since an app outside a monorepo shares no prefix.
 */
function packageNameOf(
  ref: IProjectRef,
  input: Pick<IProjectScaffoldInput, 'monorepo' | 'packageScope'>
): string {
  /** Scope without its `@`. */
  const scope = (input.monorepo?.scope ?? input.packageScope ?? '').trim().replace(/^@+/, '')
  return scope === '' ? ref.project : `@${scope}/${ref.project}`
}

/** Git repository of the manifest; in a monorepo the workspace's, at `packages/<project>`. */
function repositoryOf(ref: IProjectRef, input: IProjectScaffoldInput) {
  /** Repository address. */
  const url = (input.monorepo === undefined ? input.repository : input.monorepo.repository)?.trim()
  if (url === undefined || url === '') return undefined
  return input.monorepo === undefined
    ? { type: 'git' as const, url }
    : { type: 'git' as const, url, directory: `packages/${ref.project}` }
}

/**
 * Config files that sit at the root of a repository: lint and format configs, the registries
 * (`bunfig.toml` for bun, `.npmrc` otherwise) and `.gitconfig`. A standalone project carries them;
 * a monorepo root renders them for its packages.
 */
export function rootConfigFiles(
  tools: IProjectTools,
  input: Pick<IProjectScaffoldInput, 'registries' | 'gitConfig'>
): readonly ITreeChangeInput[] {
  /** Files to write. */
  const out: ITreeChangeInput[] = []
  if (tools.lint) out.push(jsonFile('.oxlintrc.json', OXLINT_CONFIG))
  if (tools.format && !tools.bunFormat) out.push(jsonFile('.oxfmtrc.json', OXFMT_CONFIG))
  /** Registries the root writes, when any. */
  const registries =
    input.registries !== undefined && input.registries.length > 0 ? input.registries : []
  /** `bunfig.toml` text of a bun project: its registries and its formatter settings. */
  const bunfig = tools.bunConfig ? renderBunfig(registries, tools.format && tools.bunFormat) : ''
  if (bunfig !== '') out.push(treeFile('bunfig.toml', bunfig))
  if (!tools.bunConfig && registries.length > 0)
    out.push(treeFile('.npmrc', renderNpmrc(registries)))
  if (input.gitConfig !== undefined && input.gitConfig.length > 0)
    out.push(treeFile('.gitconfig', renderGitConfig(input.gitConfig)))
  return out
}

/** Encodes `value` as a pretty-printed JSON tree file. */
function jsonFile(path: string, value: unknown): ITreeChangeInput {
  return treeFile(path, `${JSON.stringify(value, null, 2)}\n`)
}

/** Tool choices of a scaffold, as they shape `package.json` and the config files. */
export type IProjectTools = {
  /** Oxlint and its `lint` script. */
  readonly lint: boolean
  /** A formatter and its `fmt` script. */
  readonly format: boolean
  /** The formatter is `bun fmt` (config in `bunfig.toml`) instead of oxfmt. */
  readonly bunFormat: boolean
  /** The `typecheck` script runs `bun check` instead of tsc. */
  readonly bunCheck: boolean
  /** The `typecheck` script runs oxlint's type check (through tsgolint) instead of tsc. */
  readonly oxlintCheck: boolean
  /** Bun reads its settings, registries included, from `bunfig.toml` instead of `.npmrc`. */
  readonly bunConfig: boolean
  /** A `prepare` script includes the project's `.gitconfig`. */
  readonly gitInclude: boolean
}

/** Dev dependencies of the chosen lint and format tools; bun's own tools need none. */
export function toolDevDependencies(tools: IProjectTools): Record<string, string> {
  return {
    ...(tools.lint ? { oxlint: TOOL_VERSIONS.oxlint } : {}),
    ...(tools.format && !tools.bunFormat ? { oxfmt: TOOL_VERSIONS.oxfmt } : {}),
    ...(tools.oxlintCheck ? { 'oxlint-tsgolint': TOOL_VERSIONS.tsgolint } : {})
  }
}

/**
 * `scripts` for the chosen tools: without `lint` or `fmt` when their tool is left out, with bun's
 * `fmt` and `typecheck` commands when chosen, and with the `prepare` script that includes the
 * project's `.gitconfig`.
 */
function toolScripts(
  scripts: Readonly<Record<string, string>>,
  tools: IProjectTools
): Record<string, string> {
  /** Kept scripts. */
  const out: Record<string, string> = { ...scripts }
  if (!tools.lint) delete out.lint
  if (!tools.format) delete out.fmt
  else if (tools.bunFormat) out.fmt = 'bun fmt src test'
  if (tools.bunCheck) out.typecheck = 'bun check'
  if (tools.oxlintCheck) out.typecheck = OXLINT_TYPECHECK
  if (tools.gitInclude) out.prepare = GIT_INCLUDE_SCRIPT
  return out
}

/** `compilerOptions.paths` of `aliases`: each pattern maps to its one target. */
function aliasPaths(aliases: Readonly<Record<string, string>>): Record<string, readonly string[]> {
  /** Paths entries. */
  const out: Record<string, readonly string[]> = {}
  for (const [pattern, target] of Object.entries(aliases)) out[pattern] = [target]
  return out
}

/** Starter page node as written to a page JSON file. */
type IStarterNode = Readonly<Record<string, unknown>>

/**
 * Starter card `id` composed from shadcn card parts: a header holding a title read from message
 * `titleKey`, and a content area around `children` when there are any.
 */
function titledCard(
  id: string,
  titleKey: string,
  children: readonly IStarterNode[] = []
): IStarterNode {
  /** Card header with its title. */
  const header = {
    id: `${id}-header`,
    part: 'shadcn:card-header',
    children: [{ id: `${id}-title`, part: 'shadcn:card-title', props: { text: { $t: titleKey } } }]
  }
  /** Card content around the given children. */
  const content = { id: `${id}-content`, part: 'shadcn:card-content', children }
  return { id, part: 'shadcn:card', children: children.length > 0 ? [header, content] : [header] }
}

/** Columns of the admin starter's orders table: the row field each shows and its heading message. */
const ORDER_COLUMNS = [
  { field: 'id', header: 'app.colOrder' },
  { field: 'customer', header: 'app.colCustomer' },
  { field: 'status', header: 'app.colStatus' },
  { field: 'amount', header: 'app.colAmount' }
] as const

/**
 * Built-in starters by preset id: `admin`, `landing` and `blank`, the platform `tianshu-web` preset
 * (admin), and the ids of the console's starter cards (`nova-zinc` admin, `tianshu-default`
 * landing). Any other id names a saved tenant or platform preset.
 */
const BUILT_IN_PRESETS: ReadonlyMap<string, 'admin' | 'landing' | 'blank'> = new Map([
  ['admin', 'admin'],
  ['landing', 'landing'],
  ['blank', 'blank'],
  ['tianshu-web', 'admin'],
  ['nova-zinc', 'admin'],
  ['tianshu-default', 'landing']
])

/** True when `preset` names a built-in starter rather than a saved preset. */
export function isBuiltInPreset(preset: string): boolean {
  return BUILT_IN_PRESETS.has(preset)
}

/**
 * What a saved preset adds to the admin starter: plugins enabled on top of the admin ones, and
 * light and dark color variables laid over the default theme tokens.
 */
export type IStarterPreset = {
  readonly plugins: readonly string[]
  readonly lightVars: Readonly<Record<string, string>>
  readonly darkVars: Readonly<Record<string, string>>
}

/**
 * Builds a valid, zero-strict-diagnostic starter Tianshu project tree for `ref` using `title`,
 * `preset` (`admin`, `landing`, `blank`, `tianshu-web`, or a saved preset id), and inherited
 * governance assets. A saved preset starts from the admin starter with `custom` laid over it. The
 * package is named `@<scope>/<project>` when the workspace is a monorepo with `scope`, else by the
 * project id alone; the scaffold step may set a standalone project's own scope later.
 */
export function buildStarterTreeChanges(
  ref: IProjectRef,
  title: string,
  preset: string,
  inheritedAssets: readonly IResolvedProjectAssetFile[] = [],
  custom?: IStarterPreset,
  scope?: string
): readonly ITreeChangeInput[] {
  /** Starter kind; a saved preset starts from the admin starter. */
  const normalizedPreset = BUILT_IN_PRESETS.get(preset) ?? 'admin'
  /** Enabled plugins for this preset (no `graphics`/`three` in `admin`, `landing`, or `blank`). */
  const presetPlugins = [
    ...new Set([
      ...STARTER_PLUGINS,
      ...(normalizedPreset === 'admin' ? ['devtools'] : []),
      ...(custom?.plugins ?? [])
    ])
  ]
  /** Light theme tokens: the defaults with the preset's light variables laid over them. */
  const lightTokens = { ...DEFAULT_LIGHT_TOKENS, ...custom?.lightVars }
  /** Dark theme tokens: the defaults with the preset's dark variables laid over them. */
  const darkTokens = { ...DEFAULT_DARK_TOKENS, ...custom?.darkVars }
  /** Theme styling strategy governed by the preset (`token.css` imported by `root.css`). */
  const themeStrategy = {
    mode: 'global-style' as const,
    entryCss: 'root.css' as const,
    tokenCss: 'token.css' as const,
    importTokensInEntry: true
  }
  /**
   * Derived `package.json` manifest from the chosen preset (no `workspace:*`, no `esbuild`
   * override).
   */
  const pkgResult = deriveProjectPackageManifest({
    packageName: packageNameOf(ref, scope === undefined ? {} : { monorepo: { scope } }),
    version: '0.1.0',
    projectKind: 'app',
    presetId: normalizedPreset,
    plugins: presetPlugins,
    themeStrategy,
    private: true,
    sideEffects: ['*.css'],
    customScripts: {
      sync: 'partom pull'
    }
  })
  /** Derived `token.css` and `root.css` theme stylesheets. */
  const themeCssEntries = deriveThemeCssEntries({
    strategy: themeStrategy,
    tokens: lightTokens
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
  files.set('part.config.ts', starterConfigSource(presetPlugins))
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
        ...(Object.keys(pkgResult.overrides).length > 0 ? { overrides: pkgResult.overrides } : {})
      },
      null,
      2
    )}\n`
  )
  for (const [cssFile, cssContent] of Object.entries(themeCssEntries)) {
    files.set(`themes/${cssFile}`, `${cssContent}\n`)
  }
  files.set(
    'themes/tianshu.ts',
    [
      "import { defineTheme } from '@migaia/part-host'",
      'export default defineTheme({',
      "  default: 'dark',",
      '  system: true,',
      '  tokens: {',
      `    dark: ${JSON.stringify(darkTokens, null, 6)},`,
      `    light: ${JSON.stringify(lightTokens, null, 6)}`,
      '  }',
      '})',
      ''
    ].join('\n')
  )

  /** Plain Chinese title safe for strict `zh` UI-jargon checks when user passed an English title. */
  const zhTitle = /[A-Za-z]{3,}/.test(title)
    ? normalizedPreset === 'admin'
      ? '后台管理'
      : normalizedPreset === 'landing'
        ? '产品落地页'
        : '新建应用'
    : title
  const enMessages: Record<string, string> =
    normalizedPreset === 'admin'
      ? {
          'app.title': title,
          'app.settingsTitle': `${title} — Settings`,
          'app.filterPlaceholder': 'Filter records…',
          'app.refresh': 'Refresh',
          'app.colOrder': 'Order',
          'app.colCustomer': 'Customer',
          'app.colStatus': 'Status',
          'app.colAmount': 'Amount',
          'app.noOrders': 'No orders match the search.'
        }
      : normalizedPreset === 'landing'
        ? {
            'app.title': title,
            'app.getStarted': 'Get Started',
            'app.featureFast': 'Fast Setup',
            'app.featureTheme': 'Consistent Theme'
          }
        : {
            'app.title': title
          }
  const zhMessages: Record<string, string> =
    normalizedPreset === 'admin'
      ? {
          'app.title': zhTitle,
          'app.settingsTitle': `${zhTitle} — 设置`,
          'app.filterPlaceholder': '筛选记录…',
          'app.refresh': '刷新',
          'app.colOrder': '订单',
          'app.colCustomer': '客户',
          'app.colStatus': '状态',
          'app.colAmount': '金额',
          'app.noOrders': '没有符合搜索的订单。'
        }
      : normalizedPreset === 'landing'
        ? {
            'app.title': zhTitle,
            'app.getStarted': '立即开始',
            'app.featureFast': '快速搭建',
            'app.featureTheme': '统一主题'
          }
        : {
            'app.title': zhTitle
          }
  files.set(
    'messages/common.ts',
    [
      "import { defineMessages } from '@migaia/part-host'",
      `export const commonMessages = ${JSON.stringify({ en: enMessages, zh: zhMessages }, null, 2)} as const`,
      "export default defineMessages({ defaultLocale: 'en', catalogs: 'commonMessages' })",
      ''
    ].join('\n')
  )

  if (normalizedPreset === 'admin') {
    files.set(
      'models/item-query.ts',
      `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { search: { type: 'string' }, limit: { type: 'number' } } })\n`
    )
    files.set(
      'models/item-list.ts',
      `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { items: { type: 'array' }, total: { type: 'number' } } })\n`
    )
    files.set(
      'stores/orders-state.ts',
      [
        "import { defineStore } from '@migaia/part-host'",
        "export default defineStore({ initial: 'initialOrdersState', fields: { search: 'string', total: 'number', rows: 'array' } })",
        'export const initialOrdersState = {',
        "  search: '',",
        '  total: 3,',
        '  rows: [',
        "    { id: 'ORD-1001', customer: 'Acme Corp', status: 'paid', amount: '$1,240.00' },",
        "    { id: 'ORD-1002', customer: 'Northwind', status: 'pending', amount: '$680.00' },",
        "    { id: 'ORD-1003', customer: 'Globex', status: 'shipped', amount: '$2,150.00' }",
        '  ]',
        '}',
        ''
      ].join('\n')
    )
    files.set(
      'derives/visible-orders.ts',
      [
        "import { defineDerive } from '@migaia/part-host'",
        'type IOrderRow = {',
        '  readonly id: string',
        '  readonly customer: string',
        '  readonly status: string',
        '  readonly amount: string',
        '}',
        'type IVisibleOrdersInput = {',
        "  readonly 'orders-state': {",
        '    readonly search?: string',
        '    readonly rows?: readonly IOrderRow[]',
        '  }',
        '}',
        'export function computeVisibleOrders(inputs: IVisibleOrdersInput) {',
        "  const state = inputs['orders-state']",
        "  const q = (state.search ?? '').trim().toLowerCase()",
        '  const all = state.rows ?? []',
        '  const rows =',
        '    q.length === 0',
        '      ? all',
        '      : all.filter((r) =>',
        '          `${r.id} ${r.customer} ${r.status} ${r.amount}`.toLowerCase().includes(q)',
        '        )',
        '  return { rows, total: rows.length }',
        '}',
        'export default defineDerive({',
        "  compute: 'computeVisibleOrders',",
        "  reads: ['orders-state.search', 'orders-state.rows']",
        '})',
        ''
      ].join('\n')
    )
    files.set(
      'resources/orders-api.ts',
      [
        "import { defineResource } from '@migaia/part-host'",
        'export async function listOrders() {',
        '  return {',
        '    items: [',
        "      { id: 'ORD-1001', customer: 'Acme Corp', status: 'paid', amount: '$1,240.00' },",
        "      { id: 'ORD-1002', customer: 'Northwind', status: 'pending', amount: '$680.00' },",
        "      { id: 'ORD-1003', customer: 'Globex', status: 'shipped', amount: '$2,150.00' }",
        '    ],',
        '    total: 3',
        '  }',
        '}',
        'export default defineResource({',
        "  operations: { list: 'listOrders' },",
        "  reads: ['list'],",
        "  io: { list: { input: 'item-query', output: 'item-list' } }",
        '})',
        ''
      ].join('\n')
    )
    files.set(
      'effects/set-order-search.ts',
      [
        "import { defineEffect } from '@migaia/part-host'",
        'type ISearchCtx = {',
        '  readonly detail?: string',
        "  readonly stores: { readonly 'orders-state': { get(): { search: string; total: number; rows: unknown[] }; set(next: { search: string; total: number; rows: unknown[] }): void } }",
        '}',
        'export function runSetOrderSearch(ctx: ISearchCtx) {',
        "  const cur = ctx.stores['orders-state'].get()",
        "  ctx.stores['orders-state'].set({ ...cur, search: typeof ctx.detail === 'string' ? ctx.detail : '' })",
        '}',
        'export default defineEffect({',
        "  run: 'runSetOrderSearch',",
        "  reads: ['orders-state'],",
        "  writes: ['orders-state'],",
        '  resources: []',
        '})',
        ''
      ].join('\n')
    )
    files.set(
      'effects/refresh-orders.ts',
      [
        "import { defineEffect } from '@migaia/part-host'",
        'type IOrdersCtx = {',
        "  readonly stores: { readonly 'orders-state': { get(): { search: string; total: number; rows: unknown[] }; set(next: { search: string; total: number; rows: unknown[] }): void } }",
        "  readonly resources: { readonly 'orders-api': { list(input: { search: string; limit: number }): Promise<{ items: unknown[]; total: number }> } }",
        '}',
        'export async function runRefreshOrders(ctx: IOrdersCtx) {',
        "  const cur = ctx.stores['orders-state'].get()",
        "  const res = await ctx.resources['orders-api'].list({ search: cur.search, limit: 20 })",
        "  ctx.stores['orders-state'].set({ ...cur, rows: res.items, total: res.total })",
        '  return res',
        '}',
        'export default defineEffect({',
        "  run: 'runRefreshOrders',",
        "  input: 'item-query',",
        "  result: 'item-list',",
        "  reads: ['orders-state'],",
        "  writes: ['orders-state'],",
        "  resources: ['orders-api']",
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
            id: 'admin-root',
            part: 'shadcn:stack',
            props: { direction: 'column', gap: '4' },
            children: [
              titledCard('hero-1', 'app.title', [
                {
                  id: 'filter-row',
                  part: 'shadcn:stack',
                  props: { direction: 'row', gap: '3', align: 'center' },
                  children: [
                    {
                      id: 'search-input',
                      part: 'shadcn:input',
                      props: { placeholder: { $t: 'app.filterPlaceholder' } },
                      bind: { value: { store: 'orders-state', select: 'search' } },
                      on: { change: { steps: [{ effect: 'set-order-search' }] } }
                    },
                    {
                      id: 'refresh-btn',
                      part: 'shadcn:button',
                      props: { label: { $t: 'app.refresh' } },
                      on: { click: { steps: [{ effect: 'refresh-orders' }] } }
                    }
                  ]
                }
              ]),
              {
                id: 'orders-table',
                part: 'shadcn:table',
                children: [
                  {
                    id: 'orders-head',
                    part: 'shadcn:table-header',
                    children: [
                      {
                        id: 'orders-head-row',
                        part: 'shadcn:table-row',
                        children: ORDER_COLUMNS.map((column) => ({
                          id: `orders-head-${column.field}`,
                          part: 'shadcn:table-head',
                          props: { text: { $t: column.header } }
                        }))
                      }
                    ]
                  },
                  {
                    id: 'orders-body',
                    part: 'shadcn:table-body',
                    template: {
                      rows: { derive: 'visible-orders', select: 'rows' },
                      itemKey: 'id'
                    },
                    children: [
                      {
                        id: 'orders-row',
                        part: 'shadcn:table-row',
                        children: ORDER_COLUMNS.map((column) => ({
                          id: `orders-cell-${column.field}`,
                          part: 'shadcn:table-cell',
                          bind: { text: { $item: column.field } }
                        }))
                      }
                    ]
                  }
                ]
              },
              {
                id: 'orders-empty',
                part: 'shadcn:text',
                props: { text: { $t: 'app.noOrders' }, variant: 'muted' },
                when: { $eq: [{ derive: 'visible-orders', select: 'total' }, 0] }
              }
            ]
          }
        },
        null,
        2
      )}\n`
    )
    files.set(
      'pages/settings.json',
      `${JSON.stringify(
        {
          id: 'settings',
          route: '/settings',
          root: {
            id: 'settings-root',
            part: 'shadcn:stack',
            props: { direction: 'column', gap: '4' },
            children: [titledCard('settings-card', 'app.settingsTitle')]
          }
        },
        null,
        2
      )}\n`
    )
  } else if (normalizedPreset === 'landing') {
    files.set(
      'pages/home.json',
      `${JSON.stringify(
        {
          id: 'home',
          route: '/',
          root: {
            id: 'landing-root',
            part: 'shadcn:stack',
            props: { direction: 'column', gap: '6' },
            children: [
              titledCard('hero-1', 'app.title', [
                {
                  id: 'hero-cta',
                  part: 'shadcn:button',
                  props: { label: { $t: 'app.getStarted' } }
                }
              ]),
              {
                id: 'features-row',
                part: 'shadcn:stack',
                props: { direction: 'row', gap: '4' },
                children: [
                  titledCard('feat-1', 'app.featureFast'),
                  titledCard('feat-2', 'app.featureTheme')
                ]
              }
            ]
          }
        },
        null,
        2
      )}\n`
    )
  } else {
    files.set(
      'pages/home.json',
      `${JSON.stringify(
        {
          id: 'home',
          route: '/',
          root: {
            id: 'blank-root',
            part: 'shadcn:stack',
            props: { direction: 'column', gap: '4' },
            children: [titledCard('hero-1', 'app.title')]
          }
        },
        null,
        2
      )}\n`
    )
  }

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
