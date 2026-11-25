/**
 * Preset specification validator, loader, and deterministic 9-block file renderer
 * (`framework/presets/blocks.ts`, Wave 7 D13 / Delivery R13).
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { literal } from '@migaia/part-host'
import { createHostError, HostErrorCode } from '@migaia/part-host'
import { hostErrorText } from '@migaia/part-host'
import {
  PRESET_BLOCK_NAMES,
  type IPresetBlockName,
  type IPresetLockBlockEntry,
  type IPresetLockFile,
  type IPresetRenderedFile,
  type IPresetSpec
} from './types.ts'

/** Default workspace directory storing local preset specifications. */
export const DEFAULT_PRESETS_DIR = resolve(import.meta.dirname, '../../presets')

/** Computes lowercase hex SHA-256 hash of a UTF-8 string. */
export function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

/** Validates an unknown parsed object as a complete 9-block `IPresetSpec`. */
export function validatePresetSpec(raw: unknown, sourceLabel: string): IPresetSpec {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(sourceLabel, 'root must be an object')
    )
  }
  /** Candidate preset root fields. */
  const candidate = raw as {
    readonly id?: unknown
    readonly name?: unknown
    readonly version?: unknown
    readonly blocks?: unknown
  }
  if (typeof candidate.id !== 'string' || candidate.id.length === 0) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(sourceLabel, 'missing string "id"')
    )
  }
  if (typeof candidate.name !== 'string' || candidate.name.length === 0) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(sourceLabel, 'missing string "name"')
    )
  }
  if (typeof candidate.version !== 'string' || candidate.version.length === 0) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(sourceLabel, 'missing string "version"')
    )
  }
  if (
    candidate.blocks === null ||
    typeof candidate.blocks !== 'object' ||
    Array.isArray(candidate.blocks)
  ) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(sourceLabel, 'missing "blocks" object')
    )
  }
  /** Candidate blocks map checked against all 9 required block names. */
  const blocks = candidate.blocks as Record<string, unknown>
  for (const blockName of PRESET_BLOCK_NAMES) {
    const block = blocks[blockName]
    if (block === null || typeof block !== 'object' || Array.isArray(block)) {
      throw createHostError(
        HostErrorCode.PRESET_INVALID,
        hostErrorText.presetInvalid(sourceLabel, `missing block "${blockName}"`)
      )
    }
    const ver = (block as { readonly version?: unknown }).version
    if (typeof ver !== 'string' || ver.length === 0) {
      throw createHostError(
        HostErrorCode.PRESET_INVALID,
        hostErrorText.presetInvalid(sourceLabel, `block "${blockName}" missing string "version"`)
      )
    }
  }
  return raw as IPresetSpec
}

/** Resolves a preset id or file path and loads its validated `IPresetSpec`. */
export function loadPresetSpec(
  presetPathOrId: string,
  presetsDir: string = DEFAULT_PRESETS_DIR
): { readonly path: string; readonly spec: IPresetSpec } {
  /** Candidate file paths checked in priority order. */
  const candidates =
    presetPathOrId.endsWith('.json') || presetPathOrId.includes('/')
      ? [resolve(presetPathOrId)]
      : [
          join(presetsDir, `${presetPathOrId}.preset.json`),
          join(presetsDir, `${presetPathOrId}.json`)
        ]
  /** First existing preset file path. */
  const matched = candidates.find((p) => existsSync(p))
  if (matched === undefined) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(
        presetPathOrId,
        `file not found (checked ${candidates.join(', ')})`
      )
    )
  }
  /** Parsed raw JSON object. */
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(matched, 'utf8'))
  } catch (error) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(matched, 'malformed JSON'),
      error
    )
  }
  return { path: matched, spec: validatePresetSpec(parsed, matched) }
}

/** Creates one rendered file record with its SHA-256 content hash. */
function makeFile(
  path: string,
  block: IPresetBlockName,
  blockVersion: string,
  content: string
): IPresetRenderedFile {
  return { path, block, blockVersion, content, hash: sha256(content) }
}

/** Renders the `shadcn` block into `components.json`. */
function renderShadcnBlock(spec: IPresetSpec): IPresetRenderedFile {
  const b = spec.blocks.shadcn
  const payload = {
    $schema: 'https://ui.shadcn.com/schema.json',
    style: b.style ?? 'new-york',
    rsc: b.rsc ?? false,
    tsx: true,
    tailwind: {
      config: '',
      css: spec.blocks.tailwind.cssPath ?? 'src/index.css',
      baseColor: b.baseColor ?? spec.blocks.tailwind.baseColor ?? 'neutral',
      cssVariables: b.cssVariables ?? true
    },
    iconLibrary: b.iconLibrary ?? 'lucide',
    aliases: b.aliases ?? {
      components: '@/components',
      utils: '@/lib/utils',
      ui: '@/components/ui'
    }
  }
  return makeFile('components.json', 'shadcn', b.version, `${JSON.stringify(payload, null, 2)}\n`)
}

/** Renders the `tailwind` block into its configured stylesheet (`src/index.css`). */
function renderTailwindBlock(spec: IPresetSpec): IPresetRenderedFile {
  const b = spec.blocks.tailwind
  /** Stylesheet path relative to the target project root. */
  const cssPath = b.cssPath ?? 'src/index.css'
  /** Output CSS lines. */
  const lines: string[] = ['@import "tailwindcss";']
  for (const plugin of b.plugins ?? ['tw-animate-css']) {
    lines.push(`@import "${plugin}";`)
  }
  if (b.themeTokens && Object.keys(b.themeTokens).length > 0) {
    lines.push('', ':root {')
    for (const [k, v] of Object.entries(b.themeTokens)) {
      lines.push(`  ${k.startsWith('--') ? k : `--${k}`}: ${v};`)
    }
    lines.push('}')
  }
  lines.push('')
  return makeFile(cssPath, 'tailwind', b.version, lines.join('\n'))
}

/** Renders the `vite` block into `vite.config.ts`. */
function renderViteBlock(spec: IPresetSpec): IPresetRenderedFile {
  const b = spec.blocks.vite
  const port = b.port ?? 5173
  const outDir = b.outDir ?? 'dist'
  const lines = [
    "import { join } from 'node:path'",
    "import react from '@vitejs/plugin-react'",
    "import tailwindcss from '@tailwindcss/vite'",
    "import { defineConfig } from 'vite'",
    '',
    'export default defineConfig({',
    '  plugins: [react(), tailwindcss()],',
    "  resolve: { alias: { '@': join(import.meta.dirname, 'src') } },",
    `  server: { port: ${port} },`,
    `  build: { outDir: '${outDir}' }`,
    '})',
    ''
  ]
  return makeFile('vite.config.ts', 'vite', b.version, lines.join('\n'))
}

/** Renders the `tsconfig` block into `tsconfig.json`. */
function renderTsconfigBlock(spec: IPresetSpec): IPresetRenderedFile {
  const b = spec.blocks.tsconfig
  const payload = {
    compilerOptions: {
      target: b.target ?? 'ES2023',
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: b.jsx ?? 'react-jsx',
      strict: b.strict ?? true,
      noEmit: true,
      allowImportingTsExtensions: true,
      paths: b.paths ?? { '@/*': ['./src/*'] }
    },
    include: ['src', 'pages', 'parts', 'stores', 'part.config.ts']
  }
  return makeFile('tsconfig.json', 'tsconfig', b.version, `${JSON.stringify(payload, null, 2)}\n`)
}

/** Renders the `oxc` block into `.oxlintrc.json` and `.oxfmtrc.json`. */
function renderOxcBlock(spec: IPresetSpec): readonly IPresetRenderedFile[] {
  const b = spec.blocks.oxc
  const oxlint = b.oxlint ?? {
    categories: { correctness: 'error', suspicious: 'warn' },
    rules: b.rules ?? { 'no-unused-vars': 'error' }
  }
  const oxfmt = b.oxfmt ?? {
    printWidth: b.printWidth ?? 120,
    singleQuote: b.singleQuote ?? true,
    semi: b.semi ?? false
  }
  return [
    makeFile('.oxlintrc.json', 'oxc', b.version, `${JSON.stringify(oxlint, null, 2)}\n`),
    makeFile('.oxfmtrc.json', 'oxc', b.version, `${JSON.stringify(oxfmt, null, 2)}\n`)
  ]
}

/** Renders the `packageManager` block (`bunfig.toml` or `pnpm-workspace.yaml`). */
function renderPackageManagerBlock(spec: IPresetSpec): IPresetRenderedFile {
  const b = spec.blocks.packageManager
  if (b.manager === 'pnpm') {
    /** Workspace globs for `pnpm-workspace.yaml`. */
    const packages = b.workspacePackages ?? ['packages/*']
    const lines = ['packages:', ...packages.map((p) => `  - '${p}'`), '']
    return makeFile('pnpm-workspace.yaml', 'packageManager', b.version, lines.join('\n'))
  }
  /** Bun configuration lines for `bunfig.toml`. */
  const lines = [
    '[install]',
    `lockfile = ${b.lockfile !== false}`,
    ...(b.registry ? [`registry = "${b.registry}"`] : []),
    ''
  ]
  return makeFile('bunfig.toml', 'packageManager', b.version, lines.join('\n'))
}

/** Renders the `packageJson` block into `package.json`. */
function renderPackageJsonBlock(spec: IPresetSpec, projectName: string): IPresetRenderedFile {
  const b = spec.blocks.packageJson
  const payload = {
    name: b.name ?? projectName,
    private: b.private ?? true,
    type: 'module',
    scripts: b.scripts ?? {
      dev: 'vite',
      build: 'vite build',
      typecheck: 'tsc --noEmit'
    },
    dependencies: b.dependencies ?? {
      react: '^19.0.0',
      'react-dom': '^19.0.0',
      tailwindcss: '^4.0.0'
    },
    devDependencies: b.devDependencies ?? {
      typescript: '^5.9.0',
      vite: '^8.0.0',
      '@vitejs/plugin-react': '^6.0.0',
      '@tailwindcss/vite': '^4.0.0'
    }
  }
  return makeFile('package.json', 'packageJson', b.version, `${JSON.stringify(payload, null, 2)}\n`)
}

/** Renders the `git` block into `.gitignore`. */
function renderGitBlock(spec: IPresetSpec): IPresetRenderedFile {
  const b = spec.blocks.git
  const entries = b.ignore ?? ['node_modules/', 'dist/', '.generated/', '.env.local', '*.log']
  return makeFile('.gitignore', 'git', b.version, `${entries.join('\n')}\n`)
}

/** Renders the `partConfig` block into `part.config.ts` and `part.project.json`. */
function renderPartConfigBlock(
  spec: IPresetSpec,
  projectName: string
): readonly IPresetRenderedFile[] {
  const b = spec.blocks.partConfig
  const configObj: Record<string, unknown> = {
    plugins: b.plugins ?? ['shadcn', 'shell', 'router-react-router'],
    ...(b.http ? { http: b.http } : {}),
    ...(b.router ? { router: b.router } : {}),
    ...(b.libraries ? { libraries: b.libraries } : {}),
    ...(b.pluginOptions ? { pluginOptions: b.pluginOptions } : {})
  }
  const configText = `/** Generated from preset "${spec.id}" (${spec.version}). */\nexport default ${literal(configObj)}\n`
  const projectManifest = {
    org: b.org ?? 'acme',
    project: b.project ?? projectName,
    title: b.title ?? spec.name
  }
  return [
    makeFile('part.config.ts', 'partConfig', b.version, configText),
    makeFile(
      'part.project.json',
      'partConfig',
      b.version,
      `${JSON.stringify(projectManifest, null, 2)}\n`
    )
  ]
}

/** Renders all 9 versioned blocks of `spec` into deterministic target files. */
export function renderPresetFiles(
  spec: IPresetSpec,
  projectName?: string
): readonly IPresetRenderedFile[] {
  /** Safe package/project name fallback derived from preset id or caller hint. */
  const resolvedName = (projectName ? basename(projectName) : spec.id)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
  return [
    renderShadcnBlock(spec),
    renderTailwindBlock(spec),
    renderViteBlock(spec),
    renderTsconfigBlock(spec),
    ...renderOxcBlock(spec),
    renderPackageManagerBlock(spec),
    renderPackageJsonBlock(spec, resolvedName),
    renderGitBlock(spec),
    ...renderPartConfigBlock(spec, resolvedName)
  ]
}

/** Builds the `.partom-preset-lock.json` snapshot object from rendered preset files. */
export function buildPresetLock(
  spec: IPresetSpec,
  files: readonly IPresetRenderedFile[]
): IPresetLockFile {
  /** Per-block file snapshot map keyed by block name. */
  const blocks = {} as Record<IPresetBlockName, IPresetLockBlockEntry>
  for (const blockName of PRESET_BLOCK_NAMES) {
    /** Mutable file snapshots belonging to `blockName`. */
    const blockFiles: Record<string, { readonly hash: string; readonly content: string }> = {}
    for (const file of files) {
      if (file.block === blockName) {
        blockFiles[file.path] = { hash: file.hash, content: file.content }
      }
    }
    blocks[blockName] = {
      version: spec.blocks[blockName].version,
      files: blockFiles
    }
  }
  return {
    version: 1,
    presetId: spec.id,
    presetVersion: spec.version,
    createdAt: new Date().toISOString(),
    blocks
  }
}
