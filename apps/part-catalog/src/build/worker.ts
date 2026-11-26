/**
 * Standalone isolated child-process build worker executed inside a materialized temporary project
 * directory.
 *
 * Enforces an explicit outbound host allowlist on `globalThis.fetch` and Node `http`/`https`/`net`
 * before executing any project build script, strips project metadata and configuration files from
 * default static production bundles, and writes the produced artifact bytes to
 * `PART_BUILD_OUTFILE`.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CatalogFailure, Code } from '../failure.ts'

/** Environment keys consumed by the isolated child-process worker. */
const ENV_WORKDIR = 'PART_BUILD_WORKDIR'
const ENV_REV = 'PART_BUILD_REV'
const ENV_ALLOWED_HOSTS = 'PART_BUILD_ALLOWED_HOSTS'
const ENV_OUTFILE = 'PART_BUILD_OUTFILE'

/** Root configuration and metadata file names excluded from static production artifacts. */
const EXCLUDED_CONFIG_FILES: ReadonlySet<string> = new Set([
  'part.project.json',
  'part.config.ts',
  'part.config.mts',
  'part.libs.lock.json',
  'components.json'
])

/** Top-level metadata directories excluded from static production artifacts. */
const EXCLUDED_DIRS: ReadonlySet<string> = new Set([
  'pages',
  'fragments',
  '.git',
  '.generated',
  '.partom-sync',
  'node_modules',
  'dist'
])

/** Supported custom project build script entry points inside `workDir`. */
const CUSTOM_BUILD_SCRIPTS: readonly string[] = [
  'part.build.ts',
  'part.build.mjs',
  'scripts/build.ts',
  'scripts/build.mjs'
]

/** Runtime source file extensions included in default static production bundles. */
const RUNTIME_EXTENSIONS: readonly string[] = ['.ts', '.tsx', '.js', '.jsx', '.css']

/** Module-level CommonJS require helper for patching Node networking modules. */
const nodeRequire = createRequire(import.meta.url)

/** Native `fetch` reference captured before installing the allowlist guard. */
const nativeFetch = globalThis.fetch

/** Normalized host and hostname extracted from a URL or socket options object. */
type IHostCheckTarget = {
  readonly host: string
  readonly hostname: string
}

/** Extracts `host` and `hostname` from a URL string, `URL`, or `Request` input. */
function extractUrlHost(input: unknown): IHostCheckTarget | undefined {
  /** Candidate URL string. */
  const raw =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : typeof input === 'object' && input !== null && 'url' in input
          ? String((input as { readonly url: unknown }).url)
          : undefined
  if (raw === undefined) return undefined
  try {
    /** Parsed URL. */
    const parsed = new URL(raw)
    return { host: parsed.host.toLowerCase(), hostname: parsed.hostname.toLowerCase() }
  } catch {
    return undefined
  }
}

/** Extracts `host` and `hostname` from Node `http`/`https`/`net` connect options. */
function extractSocketHost(arg: unknown): IHostCheckTarget | undefined {
  if (typeof arg === 'string' || arg instanceof URL) return extractUrlHost(arg)
  if (typeof arg !== 'object' || arg === null) return undefined
  /** Options record. */
  const record = arg as {
    readonly host?: unknown
    readonly hostname?: unknown
    readonly port?: unknown
  }
  /** Resolved hostname string. */
  const hostname =
    typeof record.hostname === 'string'
      ? record.hostname.toLowerCase()
      : typeof record.host === 'string'
        ? record.host.toLowerCase()
        : undefined
  if (hostname === undefined || hostname === '') return undefined
  /** Combined `host:port` when port is present. */
  const host =
    record.port !== undefined && String(record.port) !== ''
      ? `${hostname}:${String(record.port)}`
      : hostname
  return { host, hostname }
}

/** Throws a coded `BUILD_FAILED` error when `target` is absent from `allowedHosts`. */
function assertHostAllowed(
  target: IHostCheckTarget | undefined,
  allowedHosts: ReadonlySet<string>
): void {
  if (target === undefined) return
  if (allowedHosts.has(target.host) || allowedHosts.has(target.hostname)) return
  throw new CatalogFailure(Code.buildFailed, {
    extra: {
      reason: 'network_blocked',
      host: target.host,
      message: `network access blocked for host "${target.host}": not in allowlist`
    }
  })
}

/** Builds a guarded `fetch.preconnect` enforcing `allowedHosts`. */
function createGuardedPreconnect(allowedHosts: ReadonlySet<string>): typeof fetch.preconnect {
  return (url: string | URL, options?: Parameters<typeof fetch.preconnect>[1]): void => {
    assertHostAllowed(extractUrlHost(url), allowedHosts)
    Reflect.apply(nativeFetch.preconnect, nativeFetch, [url, options])
  }
}

/** Builds a guarded `fetch` wrapper enforcing `allowedHosts`. */
function createGuardedFetch(allowedHosts: ReadonlySet<string>): typeof fetch {
  return Object.assign(
    (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      assertHostAllowed(extractUrlHost(input), allowedHosts)
      return Reflect.apply(nativeFetch, globalThis, [input, init]) as Promise<Response>
    },
    { preconnect: createGuardedPreconnect(allowedHosts) }
  ) as typeof fetch
}

/** Builds a guarded wrapper around a Node `http`/`https`/`net` request/connect method. */
function createGuardedNetworkCall(
  original: (...args: unknown[]) => unknown,
  allowedHosts: ReadonlySet<string>
): (...args: unknown[]) => unknown {
  return function guardedNetworkCall(this: unknown, ...args: unknown[]): unknown {
    assertHostAllowed(extractSocketHost(args[0]), allowedHosts)
    return Reflect.apply(original, this, args)
  }
}

/** Installs outbound network allowlist guards on `fetch`, `http`, `https`, and `net`. */
function installNetworkGuard(allowedHosts: ReadonlySet<string>): void {
  globalThis.fetch = createGuardedFetch(allowedHosts)
  /** Patched Node modules (fixed compile-time list of three). */
  const moduleNames = ['node:http', 'node:https', 'node:net'] as const
  for (const modName of moduleNames) {
    /** Mutable CJS module exports for `modName`. */
    const mod = nodeRequire(modName) as Record<string, unknown>
    for (const fnName of ['request', 'get', 'connect', 'createConnection'] as const) {
      if (typeof mod[fnName] === 'function') {
        mod[fnName] = createGuardedNetworkCall(
          mod[fnName] as (...args: unknown[]) => unknown,
          allowedHosts
        )
      }
    }
  }
}

/** Recursively collects runtime source files from `dir` while skipping metadata/config paths. */
function collectRuntimeFiles(root: string, dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue
      collectRuntimeFiles(root, join(dir, entry.name), out)
      continue
    }
    if (!entry.isFile()) continue
    /** POSIX relative path. */
    const rel = relative(root, join(dir, entry.name)).replaceAll('\\', '/')
    if (EXCLUDED_CONFIG_FILES.has(rel) || rel.endsWith('.json')) continue
    if (!RUNTIME_EXTENSIONS.some((ext) => rel.endsWith(ext))) continue
    out.push(rel)
  }
}

/** Strips build-time metadata definitions (`definePart`/`definePage`/etc.) from runtime source. */
function stripMetadataDefinitions(source: string): string {
  return source
    .replaceAll(/import\s+[^;]*from\s+['"]@migaia\/part-host['"];?\s*/g, '')
    .replaceAll(
      /export\s+default\s+define(?:Part|Page|Store|Resource|Effect|Fragment|ProjectConfig)\s*\([\s\S]*?\)\s*;?/g,
      ''
    )
    .trim()
}

/** Runs the default static production bundler over materialized runtime files in `workDir`. */
function runDefaultProdBuild(workDir: string, rev: number): Uint8Array {
  /** Collected relative runtime file paths. */
  const runtimePaths: string[] = []
  collectRuntimeFiles(workDir, workDir, runtimePaths)
  /** Emitted static chunks joined once at the end for O(n) assembly. */
  const chunks: string[] = [`/* static production bundle rev=${rev} */\n`]
  for (const rel of runtimePaths) {
    /** Raw source content. */
    const raw = readFileSync(join(workDir, rel), 'utf8')
    /** Metadata-stripped runtime output. */
    const cleaned = stripMetadataDefinitions(raw)
    if (cleaned.length === 0) continue
    chunks.push(`/* module:${rel} */\n${cleaned}\n`)
  }
  console.log(`[build] static prod bundle rev=${rev} modules=${runtimePaths.length}`)
  return new TextEncoder().encode(chunks.join(''))
}

/** Locates an optional custom project build script inside `workDir`. */
function findCustomBuildScript(workDir: string): string | undefined {
  for (const rel of CUSTOM_BUILD_SCRIPTS) {
    /** Candidate absolute script path. */
    const abs = join(workDir, rel)
    if (existsSync(abs)) return abs
  }
  return undefined
}

/** Executes the isolated child-process build workflow and writes the output artifact file. */
async function main(): Promise<void> {
  /** Isolated temporary working directory. */
  const workDir = process.env[ENV_WORKDIR] ?? process.cwd()
  /** Target tree revision number. */
  const rev = Number(process.env[ENV_REV] ?? '0')
  /** Output file path where artifact bytes are written. */
  const outFile = process.env[ENV_OUTFILE]
  if (outFile === undefined || outFile === '') {
    throw new CatalogFailure(Code.buildFailed, {
      extra: { message: 'missing isolated build output path' }
    })
  }
  /** Parsed allowed host list normalized to lowercase. */
  const rawAllowed = JSON.parse(process.env[ENV_ALLOWED_HOSTS] ?? '[]') as readonly string[]
  /** Set of allowed hosts/hostnames for O(1) checks. */
  const allowedHosts = new Set<string>()
  for (const host of rawAllowed) allowedHosts.add(host.toLowerCase())

  installNetworkGuard(allowedHosts)

  /** Optional custom build script in the project tree. */
  const customScript = findCustomBuildScript(workDir)
  /** Produced static artifact bytes. */
  let artifactBytes: Uint8Array
  if (customScript !== undefined) {
    /** Imported custom build script module. */
    const mod = (await import(pathToFileURL(customScript).href)) as {
      readonly default?: (ctx: {
        readonly workDir: string
        readonly rev: number
        readonly allowedHosts: readonly string[]
      }) => Promise<Uint8Array | string | { readonly artifactBytes: Uint8Array }>
    }
    if (typeof mod.default !== 'function') {
      throw new CatalogFailure(Code.buildFailed, {
        extra: { message: 'custom build script must export a default async function' }
      })
    }
    /** Script output. */
    const res = await mod.default({ workDir, rev, allowedHosts: [...allowedHosts] })
    if (res instanceof Uint8Array) {
      artifactBytes = res
    } else if (typeof res === 'string') {
      artifactBytes = new TextEncoder().encode(res)
    } else {
      artifactBytes = res.artifactBytes
    }
  } else {
    artifactBytes = runDefaultProdBuild(workDir, rev)
  }

  writeFileSync(outFile, artifactBytes)
  console.log(`[build] completed rev=${rev} bytes=${artifactBytes.byteLength}`)
}

main().catch((error: unknown) => {
  /** Failure detail written to stderr for parent log capture. */
  const extra =
    error instanceof CatalogFailure && typeof error.extra?.message === 'string'
      ? error.extra.message
      : error instanceof Error
        ? error.message
        : String(error)
  console.error(`[build-error] ${extra}`)
  process.exit(1)
})
