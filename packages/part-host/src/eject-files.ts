/**
 * File work of `ejectProject`: copying the project source, following module imports from the entry
 * to find the files the ejected app needs, dropping the rest, and finding the installed versions of
 * the packages it imports. Every walk is iterative and linear in files and imports.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  statSync
} from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { resolveProjectAlias, type IProjectAliases } from './project-aliases.ts'
import { WORKSPACE_ROOT_DIR } from './vite/resolve.ts'

/** Folder names never copied from a project: generated output, installed packages, build output. */
const SKIPPED_DIRS: ReadonlySet<string> = new Set(['.generated', 'node_modules', 'dist'])

/**
 * Module specifiers of `import … from`, `export … from`, `import('…')` and `import '…'`. Group 2 is
 * the specifier.
 */
const IMPORT_PATTERN = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"\n]+)\1/g

/** Extensions of modules whose imports are followed; other reachable files are leaves. */
const MODULE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.js',
  '.jsx',
  '.mjs'
])

/** Suffixes tried, in order, for a relative import written without its file name. */
const IMPORT_SUFFIXES = ['', '.ts', '.tsx', '.js', '/index.ts', '/index.tsx', '/index.js'] as const

/** What the import walk found: the files reached, imports leaving the output, and package names. */
export type IImportWalk = {
  /** Absolute paths of every reached file. */
  readonly reached: ReadonlySet<string>
  /** `file -> import` for each relative import resolving outside the output directory. */
  readonly outside: readonly string[]
  /** Package names of the bare imports, in first-seen order. */
  readonly packages: ReadonlySet<string>
}

/**
 * Copies the project at `from` to `to`, skipping generated output, installed packages, build output
 * and entries whose names start with a dot.
 */
export function copyProjectSource(from: string, to: string): void {
  /** Folders left to copy, as source and destination pairs. */
  const pending: [string, string][] = [[from, to]]
  for (let at = 0; at < pending.length; at += 1) {
    const [source, target] = pending[at] as [string, string]
    mkdirSync(target, { recursive: true })
    for (const entry of readdirSync(source, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || SKIPPED_DIRS.has(entry.name)) continue
      if (entry.isDirectory()) pending.push([join(source, entry.name), join(target, entry.name)])
      else if (entry.isFile()) copyFileSync(join(source, entry.name), join(target, entry.name))
    }
  }
}

/** Every file under `dir`, as absolute paths in walk order. */
export function listFilesUnder(dir: string): string[] {
  /** Files found. */
  const files: string[] = []
  /** Folders left to read. */
  const pending = [dir]
  for (let at = 0; at < pending.length; at += 1) {
    /** Folder read now. */
    const folder = pending[at] as string
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) pending.push(join(folder, entry.name))
      else if (entry.isFile()) files.push(join(folder, entry.name))
    }
  }
  return files
}

/** Package name of bare specifier `spec`: its first segment, or its first two when scoped. */
export function packageNameOf(spec: string): string {
  /** Path segments. */
  const parts = spec.split('/')
  return spec.startsWith('@') ? `${parts[0]}/${parts[1] ?? ''}` : (parts[0] as string)
}

/**
 * File local import `spec` of `fromFile` names (relative, or mapped by a project path alias in
 * `aliases`), or undefined when no candidate exists.
 */
function resolveLocalImport(
  fromFile: string,
  spec: string,
  aliases: IProjectAliases | undefined
): string | undefined {
  /** Specifier without a query. */
  const path = spec.split('?')[0] as string
  /** Path the specifier names. */
  const base = resolveProjectAlias(aliases, path) ?? resolve(dirname(fromFile), path)
  for (const suffix of IMPORT_SUFFIXES) {
    /** Candidate path. */
    const candidate = `${base}${suffix}`
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return undefined
}

/** Where copied files came from: a copied import that no longer resolves is looked up there. */
export type ICopyOrigin = {
  /** Folder holding the copy. */
  readonly copyDir: string
  /** Folder the copy was made from. */
  readonly sourceDir: string
  /** Path aliases of the copy (its copied `tsconfig.json`), followed by the walk. */
  readonly copyAliases?: IProjectAliases
  /** Path aliases of the original project, for imports that resolve only from the original. */
  readonly sourceAliases?: IProjectAliases
}

/**
 * File local import `spec` of `file` reaches, and whether it leaves `outDir`. An import of a copied
 * file that resolves only from the file's original place (a path outside the project, or a folder
 * the copy skips) leaves the output too.
 */
function locateImport(
  file: string,
  spec: string,
  outDir: string,
  origin: ICopyOrigin
): { readonly target?: string; readonly outside: boolean } {
  /** Imported file inside the output. */
  const target = resolveLocalImport(file, spec, origin.copyAliases)
  if (target !== undefined) return { target, outside: relative(outDir, target).startsWith('..') }
  /** Path of `file` inside the copy. */
  const copied = relative(origin.copyDir, file)
  if (copied.startsWith('..')) return { outside: false }
  return {
    outside:
      resolveLocalImport(join(origin.sourceDir, copied), spec, origin.sourceAliases) !== undefined
  }
}

/**
 * Follows the imports of `entries` inside `outDir` (relative ones, and those a path alias of the
 * copy maps to a file): records each reached file, each local import leaving `outDir` (as `file ->
 * import`, file relative to `outDir`; see `locateImport`), and the package name of each bare import
 * (`node:` builtins left out). A relative import naming no file anywhere is skipped.
 */
export function walkImports(
  entries: readonly string[],
  outDir: string,
  origin: ICopyOrigin
): IImportWalk {
  /** Files reached. */
  const reached = new Set<string>(entries)
  /** Files in visit order; the cursor walks it as a queue. */
  const queue = [...entries]
  /** Imports leaving the output. */
  const outside: string[] = []
  /** Package names. */
  const packages = new Set<string>()
  for (let at = 0; at < queue.length; at += 1) {
    /** File read now. */
    const file = queue[at] as string
    if (!MODULE_EXTENSIONS.has(extname(file))) continue
    for (const match of readFileSync(file, 'utf8').matchAll(IMPORT_PATTERN)) {
      /** Import specifier. */
      const spec = match[2] as string
      if (spec.startsWith('node:')) continue
      /** True when a path alias of the copy maps the specifier to a file. */
      const aliased = resolveProjectAlias(origin.copyAliases, spec.split('?')[0] as string)
      if (aliased === undefined && !spec.startsWith('.')) {
        if (!spec.startsWith('/') && !spec.startsWith('virtual:')) packages.add(packageNameOf(spec))
        continue
      }
      /** Imported file and whether it leaves the output. */
      const { target, outside: leaves } = locateImport(file, spec, outDir, origin)
      if (leaves) {
        outside.push(`${relative(outDir, file).split('\\').join('/')} -> ${spec}`)
        continue
      }
      if (target === undefined || reached.has(target)) continue
      reached.add(target)
      queue.push(target)
    }
  }
  return { reached, outside, packages }
}

/**
 * Deletes the files under `dir` that are not in `keep`, then every folder left empty. Folders are
 * removed deepest first (the reverse of the walk order).
 */
export function pruneUnreached(dir: string, keep: ReadonlySet<string>): void {
  /** Folders in walk order. */
  const folders = [dir]
  for (let at = 0; at < folders.length; at += 1) {
    /** Folder read now. */
    const folder = folders[at] as string
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      /** Entry path. */
      const path = join(folder, entry.name)
      if (entry.isDirectory()) folders.push(path)
      else if (!keep.has(path)) rmSync(path, { force: true })
    }
  }
  for (let at = folders.length - 1; at > 0; at -= 1) {
    /** Folder checked for emptiness. */
    const folder = folders[at] as string
    if (readdirSync(folder).length === 0) rmdirSync(folder)
  }
}

/** Installed `package.json` of package `name` seen from `base` or one of its parent folders. */
function packageJsonFrom(name: string, base: string): string | undefined {
  /** Folder checked now. */
  let dir = base
  for (;;) {
    /** Candidate manifest. */
    const candidate = join(dir, 'node_modules', name, 'package.json')
    if (existsSync(candidate)) return candidate
    /** Parent folder. */
    const parent = dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

/**
 * Manifest of package `name`: installed where one of `bases` can see it, else the workspace package
 * of a `@migaia/` name.
 */
function findPackageJson(name: string, bases: readonly string[]): string | undefined {
  for (const base of bases) {
    /** Manifest seen from this base. */
    const found = packageJsonFrom(name, base)
    if (found !== undefined) return found
  }
  if (!name.startsWith('@migaia/')) return undefined
  /** Workspace package manifest. */
  const local = join(WORKSPACE_ROOT_DIR, 'packages', name.slice('@migaia/'.length), 'package.json')
  return existsSync(local) ? local : undefined
}

/** `version` of the manifest at `path`, or undefined when it has none. */
function versionOf(path: string): string | undefined {
  /** Manifest version field. */
  const version = (JSON.parse(readFileSync(path, 'utf8')) as { readonly version?: unknown }).version
  return typeof version === 'string' ? version : undefined
}

/**
 * Installed versions of `names` seen from `bases`. The `@migaia/` packages are looked up first and
 * their folders join the bases, so the packages they bring are found too. Names without a version
 * are returned in `missing`.
 */
export function resolveVersions(
  names: Iterable<string>,
  bases: readonly string[]
): { readonly versions: Record<string, string>; readonly missing: string[] } {
  /** Versions found. */
  const versions: Record<string, string> = {}
  /** Names without a version. */
  const missing: string[] = []
  /** Bases, extended by the folders of the platform packages. */
  const seen = [...bases]
  /** Every name, in the order given. */
  const all = [...names]
  /** Lookup order: platform packages first. */
  const order = [
    ...all.filter((name) => name.startsWith('@migaia/')),
    ...all.filter((name) => !name.startsWith('@migaia/'))
  ]
  for (const name of order) {
    /** Manifest of the package. */
    const manifest = findPackageJson(name, seen)
    /** Its version. */
    const version = manifest === undefined ? undefined : versionOf(manifest)
    if (manifest === undefined || version === undefined) {
      missing.push(name)
      continue
    }
    versions[name] = version
    if (name.startsWith('@migaia/')) seen.push(dirname(manifest))
  }
  return { versions, missing }
}
