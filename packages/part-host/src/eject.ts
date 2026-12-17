/**
 * `ejectProject`: the exit path of the platform. It copies a project, generates its production code
 * into the copy, keeps only the source the generated app reaches, and writes styles, an entry, a
 * dependency list and build configuration, so the result is a plain React + Vite project that needs
 * no metadata, editor or CLI.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join, relative, resolve } from 'node:path'
import type { IFinding } from './check.ts'
import type { IGenerateTarget } from './emit/kit.ts'
import {
  copyProjectSource,
  listFilesUnder,
  pruneUnreached,
  resolveVersions,
  walkImports
} from './eject-files.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { generate, generateProject } from './generate.ts'
import { buildGraph } from './graph-build.ts'
import type { IGraph } from './graph-types.ts'
import {
  compileProdCss,
  escapeHtmlTitle,
  loadDefaultReactTarget,
  prodIndexHtml,
  prodMainModule,
  resolveDocumentLang,
  resolveDocumentTitle
} from './prod-build.ts'
import { scanProject, type IProject } from './scan.ts'
import { hostErrorText } from './text.ts'
import {
  escapeRegExp,
  projectAliasEntries,
  type IProjectAliasEntry,
  type IProjectAliases
} from './project-aliases.ts'
import { generateProjectTypes } from './types-gen.ts'
import { HOST_PACKAGE_DIR, REACT_PLUGIN_DIR, WORKSPACE_ROOT_DIR } from './vite/resolve.ts'

/** Options of `ejectProject`. */
export type IEjectOptions = {
  /** Project folder holding `part.project.json`. */
  readonly projectDir: string
  /** Output folder; must not exist or be empty. */
  readonly outDir: string
  /** Code generation target; the React target of the project or workspace by default. */
  readonly target?: IGenerateTarget
  /** HTML title when the project metadata has none. */
  readonly title?: string
}

/** What `ejectProject` wrote. */
export type IEjectResult = {
  /** Absolute output folder. */
  readonly outDir: string
  /** Written files relative to `outDir`, POSIX separators, in walk order. */
  readonly files: readonly string[]
  /** Runtime packages and their installed versions. */
  readonly dependencies: Readonly<Record<string, string>>
  /** Build tool packages (`vite`, `typescript`) and their installed versions. */
  readonly devDependencies: Readonly<Record<string, string>>
  /** Non-blocking findings of the project check. */
  readonly diagnostics: readonly IFinding[]
}

/** Build tools every ejected project lists as dev dependencies. */
const DEV_TOOLS = ['vite', 'typescript'] as const

/** Scripts of the ejected `package.json`. */
const SCRIPTS = {
  dev: 'vite',
  build: 'vite build',
  preview: 'vite preview',
  typecheck: 'tsc --noEmit'
} as const

/** `tsconfig.json` of an ejected project: bundler resolution, real `.ts` specifiers, no emit. */
const TSCONFIG = {
  compilerOptions: {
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
  },
  include: ['src']
} as const

/** `vite.config.ts` of an ejected project: one React copy for the app and its packages. */
const VITE_CONFIG = `import { defineConfig } from 'vite'

export default defineConfig({ resolve: { dedupe: ['react', 'react-dom'] } })
`

/**
 * `tsconfig.json` text of the ejected project at `outDir`: `TSCONFIG` plus the project path aliases
 * rebased onto the ejected layout (paths relative to `outDir`, no `baseUrl`).
 */
function ejectedTsconfig(aliases: IProjectAliases | undefined, outDir: string): string {
  /** Aliases in match order. */
  const entries = projectAliasEntries(aliases)
  /** Rebased `paths`. */
  const paths: Record<string, string[]> = {}
  for (const entry of entries) paths[entry.pattern] = [relativeTarget(outDir, entry.target)]
  /** Config written. */
  const config =
    entries.length === 0
      ? TSCONFIG
      : { ...TSCONFIG, compilerOptions: { ...TSCONFIG.compilerOptions, paths } }
  return `${JSON.stringify(config, null, 2)}\n`
}

/** `target` relative to `outDir` as a `./`-prefixed POSIX path (`*` kept). */
function relativeTarget(outDir: string, target: string): string {
  /** POSIX relative path. */
  const rel = relative(outDir, target).split('\\').join('/')
  return rel.startsWith('..') ? rel : `./${rel}`
}

/** One `resolve.alias` line of the ejected Vite config for `entry`, relative to the config folder. */
function ejectedViteAliasLine(entry: IProjectAliasEntry, outDir: string): string {
  /** Target relative to the config folder, without its `./`. */
  const rel = relativeTarget(outDir, entry.target).replace(/^\.\//, '')
  /** True for a wildcard pattern (ends in its only `*`). */
  const wildcard = entry.pattern.endsWith('*')
  /** Regular expression source matching the specifier. */
  const find = wildcard
    ? `^${escapeRegExp(entry.pattern.slice(0, -1))}(.*)$`
    : `^${escapeRegExp(entry.pattern)}$`
  /** Replacement relative to the config folder (`$1` is the wildcard match). */
  const replacement = wildcard ? rel.split('*').join('$1') : rel
  return `      { find: /${find}/, replacement: \`\${root}${replacement}\` }`
}

/**
 * `vite.config.ts` text of the ejected project at `outDir`: `VITE_CONFIG` when the project has no
 * path aliases, else the same config with one `resolve.alias` entry per alias, in match order,
 * built from the config file's own folder so the output can move.
 */
function ejectedViteConfig(aliases: IProjectAliases | undefined, outDir: string): string {
  /** Aliases in match order. */
  const entries = projectAliasEntries(aliases)
  if (entries.length === 0) return VITE_CONFIG
  /** One `{ find, replacement }` line per alias. */
  const lines: string[] = []
  for (const entry of entries) lines.push(ejectedViteAliasLine(entry, outDir))
  return [
    `import { fileURLToPath } from 'node:url'`,
    `import { defineConfig } from 'vite'`,
    '',
    `/** Folder of this config; alias targets are relative to it. */`,
    `const root = fileURLToPath(new URL('./', import.meta.url))`,
    '',
    `export default defineConfig({`,
    `  resolve: {`,
    `    dedupe: ['react', 'react-dom'],`,
    `    alias: [`,
    lines.join(',\n'),
    `    ]`,
    `  }`,
    `})`,
    ''
  ].join('\n')
}

/** Name of the generated code folder inside `src`, as project code already imports it. */
const GENERATED_DIR = '.generated'

/** Writes `text` at `path`, creating its folder. */
function writeText(path: string, text: string): void {
  mkdirSync(resolve(path, '..'), { recursive: true })
  writeFileSync(path, text, 'utf8')
}

/** Throws `EJECT_OUT_NOT_EMPTY` when `outDir` exists and holds anything. */
function assertEmptyOutput(outDir: string): void {
  if (existsSync(outDir) && readdirSync(outDir).length > 0)
    throw createHostError(HostErrorCode.EJECT_OUT_NOT_EMPTY, hostErrorText.ejectOutNotEmpty(outDir))
}

/** Removes what an eject wrote: the whole folder when it created it, else its content. */
function removeOutput(outDir: string, created: boolean): void {
  if (created) {
    rmSync(outDir, { recursive: true, force: true })
    return
  }
  for (const name of readdirSync(outDir))
    rmSync(join(outDir, name), { recursive: true, force: true })
}

/** Generated module texts of `files` keyed by path relative to `genDir`; other files left out. */
function modulesOf(files: ReadonlyMap<string, string>, genDir: string): Map<string, string> {
  /** Module texts by relative path. */
  const modules = new Map<string, string>()
  for (const [file, text] of files)
    if (/\.(?:ts|tsx)$/.test(file)) modules.set(relative(genDir, file).split('\\').join('/'), text)
  return modules
}

/**
 * Throws `EJECT_OUTPUT_DIVERGED` when the modules generated for the copy differ from a production
 * generation of the original project (computed in memory at its usual `.generated` place).
 */
function assertSameModules(
  original: { readonly project: IProject; readonly graph: IGraph; readonly dir: string },
  copy: { readonly project: IProject; readonly graph: IGraph; readonly genDir: string },
  target: IGenerateTarget
): void {
  /** Original modules. */
  const before = modulesOf(
    target.emit(original.project, original.graph, {
      outDir: join(original.dir, GENERATED_DIR),
      dev: false
    }),
    join(original.dir, GENERATED_DIR)
  )
  /** Copy modules. */
  const after = modulesOf(
    target.emit(copy.project, copy.graph, { outDir: copy.genDir, dev: false }),
    copy.genDir
  )
  /** Modules that differ or exist on one side only. */
  const differ: string[] = []
  for (const [file, text] of before) if (after.get(file) !== text) differ.push(file)
  for (const file of after.keys()) if (!before.has(file)) differ.push(file)
  if (differ.length > 0)
    throw createHostError(
      HostErrorCode.EJECT_OUTPUT_DIVERGED,
      hostErrorText.ejectOutputDiverged(differ)
    )
}

/** Npm package name of the project: `<org>-<project>` from `part.project.json`, lowercased. */
function packageNameOf(projectDir: string): string {
  /** Project manifest. */
  const manifest = JSON.parse(readFileSync(join(projectDir, 'part.project.json'), 'utf8')) as {
    readonly org?: unknown
    readonly project?: unknown
  }
  /** Name parts present. */
  const parts = [manifest.org, manifest.project].filter(
    (part): part is string => typeof part === 'string' && part.length > 0
  )
  /** Lowercased name with unsupported characters replaced. */
  const name = parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
  return name.length > 0 ? name : 'app'
}

/** Versions of `names` and the dev tools, or `EJECT_DEPENDENCY_UNRESOLVED` naming what is missing. */
function dependencyVersions(
  names: ReadonlySet<string>,
  projectDir: string
): { readonly dependencies: Record<string, string>; readonly dev: Record<string, string> } {
  /** Folders packages are looked up from. */
  const bases = [projectDir, HOST_PACKAGE_DIR, REACT_PLUGIN_DIR, WORKSPACE_ROOT_DIR]
  /** Runtime packages. */
  const runtime = resolveVersions(names, bases)
  /** Build tools. */
  const tools = resolveVersions(DEV_TOOLS, bases)
  /** Packages without a version. */
  const missing = [...runtime.missing, ...tools.missing]
  if (missing.length > 0)
    throw createHostError(
      HostErrorCode.EJECT_DEPENDENCY_UNRESOLVED,
      hostErrorText.ejectDependencyUnresolved(missing)
    )
  return { dependencies: runtime.versions, dev: tools.versions }
}

/**
 * Writes the ejected project into `outDir` (already created): copy, generation, types, styles,
 * entry, pruning, manifest and configuration. Throws the coded errors of the module contract.
 */
async function writeEjected(
  original: { readonly project: IProject; readonly graph: IGraph; readonly dir: string },
  outDir: string,
  target: IGenerateTarget,
  title: string | undefined
): Promise<Omit<IEjectResult, 'diagnostics'>> {
  /** Copied source folder. */
  const srcDir = join(outDir, 'src')
  copyProjectSource(original.dir, srcDir)
  /** Scanned copy. */
  const project = await scanProject(srcDir)
  /** Graph of the copy. */
  const graph = buildGraph(project)
  /** Generated code folder. */
  const genDir = join(srcDir, GENERATED_DIR)
  generate(project, graph, { outDir: genDir, dev: false }, target)
  writeText(join(genDir, 'project-types.d.ts'), generateProjectTypes(project))
  writeText(join(srcDir, 'app.css'), await compileProdCss(project, original.dir, srcDir, genDir))
  /** Entry module. */
  const main = join(srcDir, 'main.tsx')
  writeText(main, prodMainModule(existsSync(join(genDir, 'boot.ts'))))
  /** Files the app reaches from its entry and generated code. */
  const walk = walkImports([main, ...listFilesUnder(genDir)], outDir, {
    copyDir: srcDir,
    sourceDir: original.dir,
    ...(project.aliases === undefined ? {} : { copyAliases: project.aliases }),
    ...(original.project.aliases === undefined ? {} : { sourceAliases: original.project.aliases })
  })
  if (walk.outside.length > 0)
    throw createHostError(
      HostErrorCode.EJECT_IMPORT_OUTSIDE,
      hostErrorText.ejectImportOutside(walk.outside)
    )
  // After the import check, so a workspace source link reports the import rather than the paths
  // it makes differ.
  assertSameModules(original, { project, graph, genDir }, target)
  /** Files kept: those reached, the styles, and declaration files (global types nobody imports). */
  const keep = new Set([...walk.reached, join(srcDir, 'app.css')])
  for (const file of listFilesUnder(srcDir)) if (file.endsWith('.d.ts')) keep.add(file)
  pruneUnreached(srcDir, keep)
  /** Package versions. */
  const versions = dependencyVersions(walk.packages, original.dir)
  writeText(
    join(outDir, 'package.json'),
    `${JSON.stringify(
      {
        name: packageNameOf(original.dir),
        private: true,
        type: 'module',
        scripts: SCRIPTS,
        dependencies: versions.dependencies,
        devDependencies: versions.dev
      },
      null,
      2
    )}\n`
  )
  writeText(join(outDir, 'tsconfig.json'), ejectedTsconfig(project.aliases, outDir))
  writeText(join(outDir, 'vite.config.ts'), ejectedViteConfig(project.aliases, outDir))
  writeText(
    join(outDir, 'index.html'),
    prodIndexHtml(
      escapeHtmlTitle(resolveDocumentLang(project)),
      escapeHtmlTitle(resolveDocumentTitle(original.dir, original.project, title)),
      '/src/main.tsx'
    )
  )
  return {
    outDir,
    files: listFilesUnder(outDir).map((file) => relative(outDir, file).split('\\').join('/')),
    dependencies: versions.dependencies,
    devDependencies: versions.dev
  }
}

/**
 * Ejects the project at `options.projectDir` into `options.outDir` as a plain React + Vite project.
 * Refuses a non-empty output (`EJECT_OUT_NOT_EMPTY`) and a project with problems
 * (`METADATA_PROBLEMS`) before writing; on any later failure removes what it wrote and rethrows the
 * original error.
 */
export async function ejectProject(options: IEjectOptions): Promise<IEjectResult> {
  /** Canonical project folder. */
  const projectDir = realpathSync(resolve(options.projectDir))
  /** Output folder. */
  const outDir = resolve(options.outDir)
  assertEmptyOutput(outDir)
  /** Checked original project. */
  const checked = await generateProject({ projectDir, checkOnly: true })
  /** Generation target. */
  const target = options.target ?? (await loadDefaultReactTarget(projectDir))
  /** True when this eject creates the output folder. */
  const created = !existsSync(outDir)
  mkdirSync(outDir, { recursive: true })
  try {
    /** Written project. */
    const written = await writeEjected(
      { project: checked.project, graph: checked.graph, dir: projectDir },
      outDir,
      target,
      options.title
    )
    return { ...written, diagnostics: checked.findings }
  } catch (error) {
    removeOutput(outDir, created)
    throw error
  }
}
