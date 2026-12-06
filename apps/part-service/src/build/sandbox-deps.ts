/**
 * Sandbox dependency installer with content-addressed cache for isolated project builds.
 *
 * Reads the project's own `package.json`, computes a SHA-256 cache key over its declared
 * dependencies, and installs/materializes ONLY the project's declared dependencies into a sandbox
 * cache directory (`PART_BUILD_DEPS_CACHE_DIR` or `<tmpdir>/part-build-deps-cache`), never
 * symlinking monorepo app or example `node_modules`.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DIST_INPUT_DIGEST_FILE } from '../text.ts'

/** Result returned by `prepareSandboxDependencies`. */
export type ISandboxDepsHandle = {
  readonly cacheHit: boolean
  readonly depsHash: string
  readonly packageCount: number
  readonly cleanup: () => void
}

/** Subset of `package.json` fields relevant to dependency installation. */
type IProjectPackageJson = {
  readonly name?: string
  readonly version?: string
  readonly dependencies?: Readonly<Record<string, string>>
  readonly devDependencies?: Readonly<Record<string, string>>
  readonly peerDependencies?: Readonly<Record<string, string>>
  readonly overrides?: Readonly<Record<string, string>>
}

/** Optional local package directory for unpublished `@migaia/*` platform packages. */
const DEFAULT_LOCAL_PACKAGES_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  '..',
  'packages'
)

/** Local platform packages a sandbox copies, and the external packages it installs. */
type ICollectedDeps = {
  readonly externalDeps: Record<string, string>
  readonly localPlatformPkgs: readonly { readonly name: string; readonly dir: string }[]
}

/**
 * Order-independent digest of every file under `dir`: the XOR of one SHA-256 per file over its
 * relative path and content, so the walk order of the file system does not matter and no sort is
 * needed. Empty when `dir` is missing.
 */
function treeDigest(dir: string): string {
  if (!existsSync(dir)) return ''
  /** XOR accumulator of the per-file digests. */
  const acc = Buffer.alloc(32)
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    /** Absolute path of the file. */
    const file = join(entry.parentPath, entry.name)
    /** Digest of this file's path and content. */
    const one = createHash('sha256').update(relative(dir, file)).update(readFileSync(file)).digest()
    for (let i = 0; i < 32; i += 1) acc[i] = (acc[i] ?? 0) ^ (one[i] ?? 0)
  }
  return acc.toString('hex')
}

/**
 * Build identity of a local platform package: its dist input digest, which a rebuild from changed
 * sources changes. A package without build output (it ships its sources) is identified by its
 * manifest and a digest of its `src` tree, so a source edit reaches the sandbox too.
 */
function localBuildIdentity(dir: string): string {
  /** Dist stamp written by the package build. */
  const stamp = join(dir, 'dist', DIST_INPUT_DIGEST_FILE)
  if (existsSync(stamp)) return readFileSync(stamp, 'utf8')
  return `${readFileSync(join(dir, 'package.json'), 'utf8')}\n${treeDigest(join(dir, 'src'))}`
}

/**
 * Computes a short deterministic SHA-256 hash of a project's declared dependency maps and of the
 * build identity of every local platform package the sandbox copies, so a rebuilt package gets a
 * fresh cache entry instead of the first copy.
 */
function hashDeclaredDeps(pkg: IProjectPackageJson, collected: ICollectedDeps): string {
  /** Build identity per local package, in walk order. */
  const localBuilds: Record<string, string> = {}
  for (const local of collected.localPlatformPkgs) {
    localBuilds[local.name] = localBuildIdentity(local.dir)
  }
  const normalized = {
    schema: 'sandbox-deps-v3',
    dependencies: pkg.dependencies ?? {},
    devDependencies: pkg.devDependencies ?? {},
    peerDependencies: pkg.peerDependencies ?? {},
    overrides: pkg.overrides ?? {},
    localBuilds
  }
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex').slice(0, 24)
}

/** Resolves a local unpublished `@migaia/<name>` package directory when present on disk. */
function findLocalPlatformPackage(pkgName: string): string | undefined {
  if (!pkgName.startsWith('@migaia/')) return undefined
  const shortName = pkgName.slice('@migaia/'.length)
  const localRoot = process.env.PART_BUILD_LOCAL_PACKAGES_DIR ?? DEFAULT_LOCAL_PACKAGES_ROOT
  const candidate = join(localRoot, shortName)
  return existsSync(join(candidate, 'package.json')) ? candidate : undefined
}

/** Materializes a declared `@migaia/*` package into `nodeModulesDir` by copying its package files. */
function materializeLocalPackage(pkgName: string, sourceDir: string, nodeModulesDir: string): void {
  const targetDir = join(nodeModulesDir, pkgName)
  mkdirSync(dirname(targetDir), { recursive: true })
  if (existsSync(targetDir)) return
  mkdirSync(targetDir, { recursive: true })
  const pkgJsonPath = join(sourceDir, 'package.json')
  if (existsSync(pkgJsonPath)) {
    cpSync(pkgJsonPath, join(targetDir, 'package.json'))
  }
  for (const sub of ['dist', 'src']) {
    const subPath = join(sourceDir, sub)
    if (existsSync(subPath)) {
      cpSync(subPath, join(targetDir, sub), { recursive: true })
    }
  }
}

/**
 * Walks declared dependencies (including transitive runtime dependencies of local `@migaia/*`
 * packages) into external npm specs and local `@migaia/*` packages in O(V+E).
 */
function collectTransitiveDeps(allDeclared: Readonly<Record<string, string>>): ICollectedDeps {
  const externalDeps: Record<string, string> = {}
  const localPlatformPkgs: Array<{ readonly name: string; readonly dir: string }> = []
  const visitedLocal = new Set<string>()
  const queue: Array<readonly [string, string]> = Object.entries(allDeclared)

  for (let i = 0; i < queue.length; i += 1) {
    const entry = queue[i]
    if (entry === undefined) continue
    const [pkgName, range] = entry
    const localDir = findLocalPlatformPackage(pkgName)
    if (localDir !== undefined) {
      if (visitedLocal.has(pkgName)) continue
      visitedLocal.add(pkgName)
      localPlatformPkgs.push({ name: pkgName, dir: localDir })
      try {
        const localPkg = JSON.parse(
          readFileSync(join(localDir, 'package.json'), 'utf8')
        ) as IProjectPackageJson
        for (const [depName, depRange] of Object.entries(localPkg.dependencies ?? {})) {
          queue.push([depName, depRange])
        }
      } catch {
        /* Ignore unreadable local package manifest. */
      }
    } else if (!range.startsWith('workspace:') && !(pkgName in externalDeps)) {
      externalDeps[pkgName] = range
    }
  }

  return { externalDeps, localPlatformPkgs }
}

/**
 * Installs external (non-`@migaia/*`) declared dependencies in `stagingDir` using `bun install`
 * against the local sandbox/Bun cache, then materializes declared `@migaia/*` packages.
 */
function installIntoStaging(
  stagingDir: string,
  collected: ICollectedDeps,
  overrides: Readonly<Record<string, string>>
): void {
  const { externalDeps, localPlatformPkgs } = collected

  const stagingNodeModules = join(stagingDir, 'node_modules')
  mkdirSync(stagingNodeModules, { recursive: true })

  if (Object.keys(externalDeps).length > 0) {
    const stagingPkg = {
      name: 'part-sandbox-deps',
      private: true,
      dependencies: externalDeps,
      ...(Object.keys(overrides).length > 0 ? { overrides } : {})
    }
    writeFileSync(join(stagingDir, 'package.json'), `${JSON.stringify(stagingPkg, null, 2)}\n`)

    /** Prefer offline cache first so airgapped / zero-network builds succeed deterministically. */
    const offline = spawnSync(
      process.execPath,
      ['install', '--offline', '--no-save', '--ignore-scripts'],
      { cwd: stagingDir, encoding: 'utf8', timeout: 120_000 }
    )
    if (offline.status !== 0) {
      /** Fall back to prefer-offline when a declared external package is not yet cached locally. */
      spawnSync(
        process.execPath,
        ['install', '--prefer-offline', '--no-save', '--ignore-scripts'],
        { cwd: stagingDir, encoding: 'utf8', timeout: 120_000 }
      )
    }
  }

  for (const local of localPlatformPkgs) {
    materializeLocalPackage(local.name, local.dir, stagingNodeModules)
  }
}

/**
 * Prepares `workDir/node_modules` from the project's own `package.json` using a content-addressed
 * sandbox cache directory. Returns a cleanup handle that removes only the temporary link in
 * `workDir`.
 */
export function prepareSandboxDependencies(workDir: string): ISandboxDepsHandle {
  const noop: ISandboxDepsHandle = {
    cacheHit: true,
    depsHash: 'none',
    packageCount: 0,
    cleanup: () => {}
  }
  const linkedNodeModules = join(workDir, 'node_modules')
  if (existsSync(linkedNodeModules)) return noop

  const pkgPath = join(workDir, 'package.json')
  if (!existsSync(pkgPath)) return noop

  let pkg: IProjectPackageJson
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as IProjectPackageJson
  } catch {
    return noop
  }

  const allDeclared: Record<string, string> = {
    ...pkg.dependencies,
    ...pkg.devDependencies
  }
  const packageCount = Object.keys(allDeclared).length
  if (packageCount === 0) return noop

  /** External and local packages the sandbox needs, walked once for the key and the install. */
  const collected = collectTransitiveDeps(allDeclared)
  const depsHash = hashDeclaredDeps(pkg, collected)
  const cacheRoot = process.env.PART_BUILD_DEPS_CACHE_DIR ?? join(tmpdir(), 'part-build-deps-cache')
  mkdirSync(cacheRoot, { recursive: true })

  const cachedEntryDir = join(cacheRoot, depsHash)
  const cachedNodeModules = join(cachedEntryDir, 'node_modules')
  let cacheHit = existsSync(cachedNodeModules)

  if (!cacheHit) {
    const stagingDir = join(cacheRoot, `.staging-${depsHash}-${process.pid}-${Date.now()}`)
    mkdirSync(stagingDir, { recursive: true })
    try {
      installIntoStaging(stagingDir, collected, pkg.overrides ?? {})
      if (!existsSync(cachedEntryDir)) {
        try {
          renameSync(stagingDir, cachedEntryDir)
        } catch {
          /* Another concurrent build populated the same hash; reuse its entry. */
          rmSync(stagingDir, { recursive: true, force: true })
          cacheHit = existsSync(cachedNodeModules)
        }
      } else {
        rmSync(stagingDir, { recursive: true, force: true })
        cacheHit = true
      }
    } catch {
      rmSync(stagingDir, { recursive: true, force: true })
      return noop
    }
  }

  if (!existsSync(cachedNodeModules)) return noop
  symlinkSync(cachedNodeModules, linkedNodeModules, 'dir')

  return {
    cacheHit,
    depsHash,
    packageCount,
    cleanup: () => {
      try {
        unlinkSync(linkedNodeModules)
      } catch {
        /* Ignore cleanup errors on temp workDir. */
      }
    }
  }
}
