/**
 * Declared pure helper unit (`defineHelper`): preset block catalog, default local presets
 * (`ecommerce-admin`, `minimal-app`), and deterministic 9-block file preview renderer.
 */
import { defineHelper } from '@migaia/part-host'
import type { IPresetBlockKey, IPresetRenderedFile, IPresetSpec } from '../types-ext.ts'

/** Compile-time ordered list of all 9 versioned preset blocks. */
export const PRESET_BLOCK_KEYS: readonly IPresetBlockKey[] = [
  'shadcn',
  'tailwind',
  'vite',
  'tsconfig',
  'oxc',
  'packageManager',
  'packageJson',
  'git',
  'partConfig'
] as const

/** Human-readable metadata for each of the 9 versioned preset blocks. */
export const PRESET_BLOCK_META: Readonly<
  Record<
    IPresetBlockKey,
    { readonly title: string; readonly outputFile: string; readonly summary: string }
  >
> = {
  shadcn: {
    title: 'shadcn/ui',
    outputFile: 'components.json',
    summary: 'UI component registry, style, aliases, and RSC flags'
  },
  tailwind: {
    title: 'Tailwind CSS',
    outputFile: 'src/index.css',
    summary: 'Tailwind v4 theme import and design tokens'
  },
  vite: {
    title: 'Vite',
    outputFile: 'vite.config.ts',
    summary: 'Vite dev/build config with partCodegen plugin'
  },
  tsconfig: {
    title: 'TypeScript',
    outputFile: 'tsconfig.json',
    summary: 'Compiler strictness, JSX mode, and path aliases'
  },
  oxc: {
    title: 'OXC Lint & Format',
    outputFile: '.oxlintrc.json',
    summary: 'oxlint + oxfmt rules and formatting options'
  },
  packageManager: {
    title: 'Package Manager',
    outputFile: 'bunfig.toml',
    summary: 'Package manager choice (`bun` or `pnpm`) and registry settings'
  },
  packageJson: {
    title: 'package.json',
    outputFile: 'package.json',
    summary: 'Project name, scripts, and runtime dependencies'
  },
  git: {
    title: 'Git',
    outputFile: '.gitignore',
    summary: 'Git ignore patterns and initial commit metadata'
  },
  partConfig: {
    title: 'Part Config',
    outputFile: 'part.config.ts',
    summary: 'Enabled Part plugins, router, HTTP feature, and libraries'
  }
}

/** Fallback local preset spec for `ecommerce-admin` when dev server presets are unavailable. */
export const DEFAULT_ECOMMERCE_PRESET: IPresetSpec = {
  id: 'ecommerce-admin',
  name: 'E-Commerce Admin',
  description:
    'Full-featured e-commerce backoffice preset with shadcn, router, forms, charts, and motion.',
  version: '1.0.0',
  blocks: {
    shadcn: {
      version: '1.0.0',
      style: 'new-york',
      baseColor: 'neutral',
      cssVariables: true,
      rsc: false
    },
    tailwind: { version: '4.1.0', cssEntry: 'src/index.css', darkMode: 'class' },
    vite: { version: '6.3.0', port: 5173, sourcemap: true },
    tsconfig: { version: '5.8.0', strict: true, jsx: 'react-jsx', baseUrl: '.' },
    oxc: { version: '1.0.0', semi: false, singleQuote: true, printWidth: 120 },
    packageManager: { version: '1.2.0', manager: 'bun', lockfile: true },
    packageJson: { version: '1.0.0', name: 'acme-ecommerce-admin', private: true },
    git: {
      version: '1.0.0',
      initialBranch: 'main',
      initialCommit: 'chore: scaffold from ecommerce-admin preset'
    },
    partConfig: {
      version: '1.0.0',
      plugins: [
        'shadcn',
        'router',
        'router-react-router',
        'http-fetch',
        'form-rhf',
        'charts-echarts',
        'motion-css'
      ],
      router: 'react-router',
      http: 'fetch'
    }
  }
}

/**
 * Renders deterministic preview files for all 9 versioned blocks of `preset` in O(1) (fixed 9
 * blocks).
 */
export function renderPresetFilesClient(preset: IPresetSpec): readonly IPresetRenderedFile[] {
  /** Reference to the 9 versioned preset blocks. */
  const b = preset.blocks
  /** Plugin list configured in `partConfig`. */
  const plugins = Array.isArray(b.partConfig?.plugins)
    ? (b.partConfig.plugins as readonly string[])
    : ['shadcn', 'router']
  /** Package manager identifier (`bun` or `pnpm`). */
  const manager = String(b.packageManager?.manager ?? 'bun')

  return [
    {
      path: 'components.json',
      block: 'shadcn',
      content: `${JSON.stringify({ style: b.shadcn?.style ?? 'new-york', rsc: b.shadcn?.rsc ?? false, tailwind: { baseColor: b.shadcn?.baseColor ?? 'neutral', cssVariables: b.shadcn?.cssVariables !== false }, aliases: { components: '@/components', utils: '@/lib/utils' } }, null, 2)}\n`
    },
    {
      path: String(b.tailwind?.cssEntry ?? 'src/index.css'),
      block: 'tailwind',
      content: `@import "tailwindcss";\n/* tailwind v${b.tailwind?.version ?? '4.1.0'} · darkMode: ${String(b.tailwind?.darkMode ?? 'class')} */\n`
    },
    {
      path: 'vite.config.ts',
      block: 'vite',
      content: `import { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\n\nexport default defineConfig({\n  plugins: [react()],\n  server: { port: ${Number(b.vite?.port ?? 5173)} },\n  build: { sourcemap: ${Boolean(b.vite?.sourcemap ?? true)} }\n})\n`
    },
    {
      path: 'tsconfig.json',
      block: 'tsconfig',
      content: `${JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', jsx: b.tsconfig?.jsx ?? 'react-jsx', strict: b.tsconfig?.strict !== false, paths: { '@/*': ['./src/*'] } } }, null, 2)}\n`
    },
    {
      path: '.oxlintrc.json',
      block: 'oxc',
      content: `${JSON.stringify({ $schema: './node_modules/oxlint/configuration_schema.json', rules: { 'no-unused-vars': 'error' } }, null, 2)}\n`
    },
    {
      path: '.oxfmtrc.json',
      block: 'oxc',
      content: `${JSON.stringify({ semi: Boolean(b.oxc?.semi ?? false), singleQuote: b.oxc?.singleQuote !== false, printWidth: Number(b.oxc?.printWidth ?? 120) }, null, 2)}\n`
    },
    {
      path: manager === 'pnpm' ? 'pnpm-workspace.yaml' : 'bunfig.toml',
      block: 'packageManager',
      content:
        manager === 'pnpm'
          ? `packages:\n  - "project/*/*"\n`
          : `[install]\nsaveTextLockfile = ${b.packageManager?.lockfile !== false}\n`
    },
    {
      path: 'package.json',
      block: 'packageJson',
      content: `${JSON.stringify({ name: String(b.packageJson?.name ?? preset.id), version: '0.1.0', private: b.packageJson?.private !== false, type: 'module', scripts: { dev: 'vite', build: 'vite build' } }, null, 2)}\n`
    },
    {
      path: '.gitignore',
      block: 'git',
      content: `node_modules/\ndist/\n.generated/\n.DS_Store\n`
    },
    {
      path: 'part.config.ts',
      block: 'partConfig',
      content: `import { defineProjectConfig } from '@migaia/part-host'\n\nexport default defineProjectConfig({\n  plugins: ${JSON.stringify(plugins)},\n  router: ${JSON.stringify(String(b.partConfig?.router ?? 'react-router'))},\n  http: ${JSON.stringify(String(b.partConfig?.http ?? 'fetch'))}\n})\n`
    }
  ]
}

export default defineHelper({})
