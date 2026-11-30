/**
 * Isolated project build queue and environment delivery pointers.
 *
 * - Each build spawns an isolated child process inside a dedicated temporary working directory with a
 *   sanitized environment, explicit outbound network host allowlist, and hard timeout kill.
 * - Failed builds record full logs and leave environment pointers untouched (`BUILD_FAILED`).
 * - Promotion moves the target environment pointer to the exact same build and artifact hash without
 *   rebuilding.
 * - Rollback restores the previous succeeded build pointer or throws `ENV_NO_PREVIOUS_BUILD`.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { EnvironmentName } from '@migaia/part-contract/commands'
import { buildGraph, checkProject, readProjectConfig, scanProject } from '@migaia/part-host'
import { CatalogFailure, Code } from '../failure.ts'
import { prefixOf, type IProjectRef } from '../project-core.ts'
import { ProjectTreeStore, sha256Bytes } from '../project-tree/index.ts'
import type { CatalogStore, ICatalogKv } from '../store.ts'

/** Lifecycle status of one queued build. */
export const BuildStatus = {
  queued: 'queued',
  running: 'running',
  succeeded: 'succeeded',
  failed: 'failed'
} as const

/** Value union of `BuildStatus`. */
export type BuildStatus = keyof typeof BuildStatus

/** Stored build record (`<prefix>/delivery/build/<id>`). */
export type IBuildRecord = {
  readonly id: string
  readonly rev: number
  readonly status: BuildStatus
  readonly artifactHash?: string
  readonly logs: readonly string[]
  readonly error?: string
  readonly actor: string
  readonly createdAt: string
  readonly finishedAt?: string
}

/** One environment pointer history entry (`<prefix>/delivery/env/<env>/history/<seq>`). */
export type IEnvDeliveryMove = {
  readonly seq: number
  readonly action: 'publish' | 'promote' | 'rollback'
  readonly buildId: string
  readonly artifactHash: string
  readonly fromEnv?: EnvironmentName
  readonly actor: string
  readonly at: string
}

/** Current delivery pointers & public read flags (`<prefix>/delivery/envs`). */
export type IEnvDeliveryState = {
  readonly pointers: Readonly<
    Partial<
      Record<
        EnvironmentName,
        { readonly buildId: string; readonly artifactHash: string; readonly seq: number }
      >
    >
  >
  readonly publicRead: Readonly<Partial<Record<EnvironmentName, boolean>>>
}

/** Isolated build worker callback executed inside a dedicated temp directory. */
export type IIsolatedBuildRunner = (context: {
  readonly workDir: string
  readonly rev: number
  readonly timeoutMs: number
  readonly allowedHosts: readonly string[]
}) => Promise<{ readonly artifactBytes: Uint8Array; readonly logs: readonly string[] }>

/** Options for `DeliveryBuildService.enqueueBuild`. */
export type IEnqueueBuildOptions = {
  readonly rev?: number
  readonly actor: string
  readonly now: string
  readonly timeoutMs?: number
  readonly allowedHosts?: readonly string[]
  readonly runner?: IIsolatedBuildRunner
}

/** Default build timeout (10 minutes). */
const DEFAULT_BUILD_TIMEOUT_MS = 10 * 60 * 1000

/** Path to the standalone isolated child-process worker script. */
const WORKER_SCRIPT_PATH = resolve(import.meta.dirname, './worker.ts')

/** Key helpers scoped under `<projectPrefix>/delivery/`. */
export const DeliveryKey = {
  build: (prefix: string, id: string): string => `${prefix}/delivery/build/${id}`,
  buildPrefix: (prefix: string): string => `${prefix}/delivery/build/`,
  artifact: (prefix: string, hash: string): string => `${prefix}/delivery/artifact/${hash}`,
  envs: (prefix: string): string => `${prefix}/delivery/envs`,
  envHistoryPrefix: (prefix: string, env: EnvironmentName): string =>
    `${prefix}/delivery/env/${env}/history/`,
  envHistory: (prefix: string, env: EnvironmentName, seq: number): string =>
    `${prefix}/delivery/env/${env}/history/${String(seq).padStart(12, '0')}`
} as const

/** Splits captured stdout/stderr chunks into non-empty log lines. */
function splitLogLines(raw: string): string[] {
  /** Non-empty trimmed lines. */
  const lines: string[] = []
  for (const line of raw.split(/\r?\n/)) {
    /** Trimmed line text. */
    const trimmed = line.trim()
    if (trimmed.length > 0) lines.push(trimmed)
  }
  return lines
}

/** Runs the standalone build worker in a dedicated child process with hard timeout termination. */
async function defaultIsolatedRunner(context: {
  readonly workDir: string
  readonly rev: number
  readonly timeoutMs: number
  readonly allowedHosts: readonly string[]
}): Promise<{ readonly artifactBytes: Uint8Array; readonly logs: readonly string[] }> {
  /** Separate temporary directory holding only the output artifact file. */
  const outDir = mkdtempSync(join(tmpdir(), 'part-catalog-out-'))
  /** Output artifact path written by the child worker. */
  const outFile = join(outDir, 'artifact.bin')
  /** Sanitized child environment exposing zero catalog secrets or other project paths. */
  const env: Record<string, string> = {
    ...(process.env.PATH === undefined ? {} : { PATH: process.env.PATH }),
    ...(process.env.HOME === undefined ? {} : { HOME: process.env.HOME }),
    ...(process.env.TMPDIR === undefined ? {} : { TMPDIR: process.env.TMPDIR }),
    PART_BUILD_WORKDIR: context.workDir,
    PART_BUILD_REV: String(context.rev),
    PART_BUILD_ALLOWED_HOSTS: JSON.stringify(context.allowedHosts),
    PART_BUILD_OUTFILE: outFile
  }
  try {
    return await spawnWorkerProcess(context.workDir, env, outFile, context.timeoutMs)
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
}

/** Spawns `WORKER_SCRIPT_PATH`, enforces `timeoutMs` with `SIGKILL`, and collects logs/artifact. */
function spawnWorkerProcess(
  workDir: string,
  env: Readonly<Record<string, string>>,
  outFile: string,
  timeoutMs: number
): Promise<{ readonly artifactBytes: Uint8Array; readonly logs: readonly string[] }> {
  /** Deferred promise settled when the child worker closes or errors. */
  const deferred = Promise.withResolvers<{
    readonly artifactBytes: Uint8Array
    readonly logs: readonly string[]
  }>()
  /**
   * Working directory: `workDir` for custom build scripts, else package dir so Bun resolves
   * workspace `node_modules` cleanly instead of auto-installing from global cache.
   */
  const hasCustomScript =
    existsSync(join(workDir, 'part.build.ts')) ||
    existsSync(join(workDir, 'part.build.mjs')) ||
    existsSync(join(workDir, 'scripts', 'build.ts')) ||
    existsSync(join(workDir, 'scripts', 'build.mjs'))
  /** Spawned isolated build child process. */
  const child = spawn(process.execPath, [WORKER_SCRIPT_PATH], {
    cwd: hasCustomScript ? workDir : resolve(import.meta.dirname, '..', '..'),
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  /** Collected stdout chunks. */
  const stdoutChunks: string[] = []
  /** Collected stderr chunks. */
  const stderrChunks: string[] = []
  /** Whether the process was terminated due to timeout. */
  let timedOut = false

  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    stdoutChunks.push(chunk)
  })
  child.stderr?.on('data', (chunk: string) => {
    stderrChunks.push(chunk)
  })

  /** Hard timeout handle that kills the child process immediately on expiry. */
  const timer = setTimeout(() => {
    timedOut = true
    child.kill('SIGKILL')
  }, timeoutMs)

  child.on('error', (err) => {
    clearTimeout(timer)
    deferred.reject(
      new CatalogFailure(Code.buildFailed, {
        cause: err,
        extra: { logs: [`ERROR: ${err.message}`] }
      })
    )
  })

  child.on('close', (code) => {
    clearTimeout(timer)
    /** Combined stdout and stderr log lines. */
    const logs = [...splitLogLines(stdoutChunks.join('')), ...splitLogLines(stderrChunks.join(''))]
    if (timedOut) {
      deferred.reject(
        new CatalogFailure(Code.buildFailed, {
          extra: {
            reason: 'timeout',
            logs: [...logs, `ERROR: build timed out after ${timeoutMs}ms`]
          }
        })
      )
      return
    }
    if (code !== 0 || !existsSync(outFile)) {
      deferred.reject(
        new CatalogFailure(Code.buildFailed, {
          extra: {
            exitCode: code,
            logs: logs.length > 0 ? logs : [`ERROR: build worker exited with code ${String(code)}`]
          }
        })
      )
      return
    }
    deferred.resolve({ artifactBytes: new Uint8Array(readFileSync(outFile)), logs })
  })

  return deferred.promise
}

/** Runs a custom `promise` with a hard timeout boundary, rejecting with `BUILD_FAILED` if exceeded. */
async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  /** Deferred timeout promise rejected when `timeoutMs` elapses. */
  const timeout = Promise.withResolvers<never>()
  /** Active timer handle cleared when `promise` settles. */
  const timer = setTimeout(() => {
    timeout.reject(
      new CatalogFailure(Code.buildFailed, {
        extra: {
          reason: 'timeout',
          logs: [`ERROR: build timed out after ${timeoutMs}ms`]
        }
      })
    )
  }, timeoutMs)
  try {
    return await Promise.race([promise, timeout.promise])
  } finally {
    clearTimeout(timer)
  }
}

/** Materializes the project tree blobs into an isolated temp working directory. */
async function materializeWorkDir(
  kv: ICatalogKv,
  prefix: string,
  workDir: string
): Promise<number> {
  /** Tree store helper. */
  const treeStore = new ProjectTreeStore()
  /** Current tree head. */
  const head = await treeStore.readHead(kv, prefix)
  for (const file of Object.values(head.files)) {
    /** File bytes. */
    const bytes = await treeStore.readBlob(kv, prefix, file.hash)
    if (bytes === null) continue
    /** Materialized target file path inside isolated temp directory. */
    const dest = join(workDir, file.path)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, bytes)
  }
  return head.rev
}

/** Manages isolated project builds and environment delivery pointers (`dev`, `staging`, `prod`). */
export class DeliveryBuildService {
  /** Backing catalog store. */
  readonly #store: CatalogStore

  /** Binds the service to `store`. */
  constructor(store: CatalogStore) {
    this.#store = store
  }

  /** Lists all recorded builds for `ref`. */
  async listBuilds(ref: IProjectRef): Promise<readonly IBuildRecord[]> {
    /** Prefix of the project. */
    const prefix = prefixOf(ref)
    /** Build records in key order. */
    const rows = await this.#store.kv.scan<IBuildRecord>(DeliveryKey.buildPrefix(prefix))
    return rows.map((row) => row.value)
  }

  /** Reads current environment delivery pointers and public-read flags. */
  async getEnvState(ref: IProjectRef): Promise<IEnvDeliveryState> {
    /** Prefix of the project. */
    const prefix = prefixOf(ref)
    return (
      (await this.#store.kv.json<IEnvDeliveryState>(DeliveryKey.envs(prefix))) ?? {
        pointers: {},
        publicRead: {}
      }
    )
  }

  /** Reads stored artifact bytes by content hash. */
  async readArtifact(ref: IProjectRef, artifactHash: string): Promise<Uint8Array | null> {
    return this.#store.kv.bytes(DeliveryKey.artifact(prefixOf(ref), artifactHash))
  }

  /**
   * Queues and runs one isolated build for `ref`, persisting logs and content-addressed artifacts
   * on success, or persisting failure logs while leaving environment pointers unchanged.
   */
  async enqueueBuild(ref: IProjectRef, options: IEnqueueBuildOptions): Promise<IBuildRecord> {
    /** Project key prefix. */
    const prefix = prefixOf(ref)
    /** Isolated temporary working directory cleaned up in `finally`. */
    const workDir = mkdtempSync(join(tmpdir(), 'part-catalog-build-'))
    /** Build identifier. */
    const buildId = `b-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`
    /** Timeout ceiling in ms. */
    const timeoutMs = options.timeoutMs ?? DEFAULT_BUILD_TIMEOUT_MS
    /** Network allowlist passed to the build worker. */
    const allowedHosts = options.allowedHosts ?? []

    try {
      /** Materialized revision number. */
      const headRev = await materializeWorkDir(this.#store.kv, prefix, workDir)
      /** Target revision. */
      const rev = options.rev ?? headRev
      /** Queued/running record saved before invoking the isolated runner. */
      const running: IBuildRecord = {
        id: buildId,
        rev,
        status: BuildStatus.running,
        logs: [],
        actor: options.actor,
        createdAt: options.now
      }
      await this.#store.kv.put(DeliveryKey.build(prefix, buildId), running)

      /**
       * Tianshu project check before bundling: reads declared sibling libraries via
       * `readProjectConfig` (never regex), stages them from the same workspace, and fails the build
       * loudly with all findings in `build.logs` on any missing library, graph problem, or error.
       */
      let buildWorkDir = workDir
      if (
        options.runner === undefined &&
        (existsSync(join(workDir, 'part.project.json')) || existsSync(join(workDir, 'pages')))
      ) {
        const stageRoot = mkdtempSync(join(tmpdir(), 'part-catalog-stage-'))
        const projDir = join(stageRoot, ref.project)
        mkdirSync(projDir, { recursive: true })
        await materializeWorkDir(this.#store.kv, prefix, projDir)
        const cfg = readProjectConfig(projDir)
        const libEntries: readonly [string, unknown][] = Array.isArray(cfg.libraries)
          ? cfg.libraries.map((spec) => [spec, spec] as const)
          : Object.entries(cfg.libraries ?? {})
        for (const [libName, libSpec] of libEntries) {
          if (typeof libSpec !== 'string' || !libSpec.startsWith('../')) continue
          const sibId = libSpec.slice('../'.length).replace(/\/+$/, '')
          if (sibId.length === 0 || sibId.includes('/')) continue
          const sibPrefix = prefixOf({
            tenant: ref.tenant,
            workspace: ref.workspace,
            project: sibId
          })
          const sibDir = join(stageRoot, sibId)
          const sibRev = await materializeWorkDir(this.#store.kv, sibPrefix, sibDir)
          if (sibRev === 0 && !existsSync(join(sibDir, 'part.project.json'))) {
            rmSync(stageRoot, { recursive: true, force: true })
            throw new CatalogFailure(Code.buildFailed, {
              extra: {
                reason: 'missing-library',
                logs: [
                  `ERROR [LIBRARY_NOT_FOUND]: declared library "${libName}" (${libSpec}) was not found in workspace "${ref.workspace}"`
                ]
              }
            })
          }
        }
        try {
          const scanned = await scanProject(projDir)
          const graph = buildGraph(scanned)
          const findings = checkProject(scanned)
          const errorLogs: string[] = [
            ...graph.problems.map((p) => `ERROR [graph]: ${p}`),
            ...findings
              .filter((f) => f.level === 'error')
              .map((f) => `ERROR [${f.code ?? 'CHECK'}] ${f.path}: ${f.message}`)
          ]
          if (errorLogs.length > 0) {
            throw new CatalogFailure(Code.buildFailed, {
              extra: { reason: 'check-failed', logs: errorLogs }
            })
          }
        } catch (checkErr) {
          rmSync(stageRoot, { recursive: true, force: true })
          throw checkErr
        }
        buildWorkDir = projDir
      }

      /** Output bytes & logs from the isolated runner. */
      let output: Awaited<ReturnType<typeof defaultIsolatedRunner>>
      try {
        output =
          options.runner === undefined
            ? await defaultIsolatedRunner({ workDir: buildWorkDir, rev, timeoutMs, allowedHosts })
            : await withTimeout(
                options.runner({ workDir, rev, timeoutMs, allowedHosts }),
                timeoutMs
              )
      } finally {
        if (buildWorkDir !== workDir) {
          rmSync(dirname(buildWorkDir), { recursive: true, force: true })
        }
      }
      /** Content hash of the produced static artifact bundle. */
      const artifactHash = sha256Bytes(output.artifactBytes)
      await this.#store.kv.putBytes(
        DeliveryKey.artifact(prefix, artifactHash),
        output.artifactBytes
      )
      /** Completed build record. */
      const succeeded: IBuildRecord = {
        ...running,
        status: BuildStatus.succeeded,
        artifactHash,
        logs: [...output.logs],
        finishedAt: new Date().toISOString()
      }
      await this.#store.kv.put(DeliveryKey.build(prefix, buildId), succeeded)
      return succeeded
    } catch (error) {
      /** Captured child-process logs if the failure already carries them. */
      const capturedLogs =
        error instanceof CatalogFailure && Array.isArray(error.extra?.logs)
          ? (error.extra.logs as readonly string[])
          : undefined
      /** Failure message persisted on the build record. */
      const message =
        capturedLogs !== undefined && capturedLogs.length > 0
          ? (capturedLogs.at(-1) as string)
          : error instanceof Error
            ? error.message
            : String(error)
      /** Final persisted failure logs. */
      const logs =
        capturedLogs !== undefined && capturedLogs.length > 0 ? capturedLogs : [`ERROR: ${message}`]
      /** Failed build record (no artifact hash written). */
      const failed: IBuildRecord = {
        id: buildId,
        rev: options.rev ?? 0,
        status: BuildStatus.failed,
        logs,
        error: message,
        actor: options.actor,
        createdAt: options.now,
        finishedAt: new Date().toISOString()
      }
      await this.#store.kv.put(DeliveryKey.build(prefix, buildId), failed)
      throw new CatalogFailure(Code.buildFailed, {
        cause: error,
        extra: { buildId, logs: failed.logs }
      })
    } finally {
      rmSync(workDir, { recursive: true, force: true })
    }
  }

  /** Points `env` at a succeeded `buildId` and records an immutable history entry. */
  async publishToEnv(
    ref: IProjectRef,
    env: EnvironmentName,
    buildId: string,
    actor: string,
    now: string
  ): Promise<IEnvDeliveryMove> {
    /** Project key prefix. */
    const prefix = prefixOf(ref)
    return this.#store.transaction(async (tx) => {
      /** Build record to publish. */
      const build = await tx.json<IBuildRecord>(DeliveryKey.build(prefix, buildId))
      if (build === undefined || build.status !== BuildStatus.succeeded || !build.artifactHash) {
        throw new CatalogFailure(Code.artifactNotFound)
      }
      return this.#moveEnvPointer(tx, prefix, env, {
        action: 'publish',
        buildId: build.id,
        artifactHash: build.artifactHash,
        actor,
        at: now
      })
    })
  }

  /** Promotes `fromEnv`'s exact build & artifact hash to `toEnv` without rebuilding. */
  async promoteEnv(
    ref: IProjectRef,
    fromEnv: EnvironmentName,
    toEnv: EnvironmentName,
    actor: string,
    now: string
  ): Promise<IEnvDeliveryMove> {
    /** Project key prefix. */
    const prefix = prefixOf(ref)
    return this.#store.transaction(async (tx) => {
      /** Current environment pointers. */
      const state = await tx.json<IEnvDeliveryState>(DeliveryKey.envs(prefix))
      /** Source environment pointer. */
      const sourcePtr = state?.pointers[fromEnv]
      if (sourcePtr === undefined) {
        throw new CatalogFailure(Code.envUnpublished)
      }
      return this.#moveEnvPointer(tx, prefix, toEnv, {
        action: 'promote',
        buildId: sourcePtr.buildId,
        artifactHash: sourcePtr.artifactHash,
        fromEnv,
        actor,
        at: now
      })
    })
  }

  /** Rolls `env` back to its previous succeeded build pointer, or throws `ENV_NO_PREVIOUS_BUILD`. */
  async rollbackEnv(
    ref: IProjectRef,
    env: EnvironmentName,
    actor: string,
    now: string
  ): Promise<IEnvDeliveryMove> {
    /** Project key prefix. */
    const prefix = prefixOf(ref)
    return this.#store.transaction(async (tx) => {
      /** Current environment state. */
      const state = await tx.json<IEnvDeliveryState>(DeliveryKey.envs(prefix))
      /** Active pointer for `env`. */
      const current = state?.pointers[env]
      if (current === undefined) {
        throw new CatalogFailure(Code.envNoPreviousBuild)
      }
      /** Full history entries of `env` in ascending seq order. */
      const history = await tx.scan<IEnvDeliveryMove>(DeliveryKey.envHistoryPrefix(prefix, env))
      /** Most recent prior move pointing to a different build than `current.buildId`. */
      let previous: IEnvDeliveryMove | undefined
      for (let i = history.length - 1; i >= 0; i -= 1) {
        /** Candidate move. */
        const move = history[i]?.value
        if (move !== undefined && move.buildId !== current.buildId) {
          previous = move
          break
        }
      }
      if (previous === undefined) {
        throw new CatalogFailure(Code.envNoPreviousBuild)
      }
      return this.#moveEnvPointer(tx, prefix, env, {
        action: 'rollback',
        buildId: previous.buildId,
        artifactHash: previous.artifactHash,
        actor,
        at: now
      })
    })
  }

  /** Toggles public read access for `env`. */
  async setPublicRead(ref: IProjectRef, env: EnvironmentName, enabled: boolean): Promise<void> {
    /** Project key prefix. */
    const prefix = prefixOf(ref)
    await this.#store.transaction(async (tx) => {
      /** Existing env delivery state. */
      const state = (await tx.json<IEnvDeliveryState>(DeliveryKey.envs(prefix))) ?? {
        pointers: {},
        publicRead: {}
      }
      await tx.put(DeliveryKey.envs(prefix), {
        pointers: state.pointers,
        publicRead: { ...state.publicRead, [env]: enabled }
      } satisfies IEnvDeliveryState)
    })
  }

  /** Updates one environment pointer and appends the monotonic move record inside `tx`. */
  async #moveEnvPointer(
    tx: ICatalogKv,
    prefix: string,
    env: EnvironmentName,
    input: {
      readonly action: 'publish' | 'promote' | 'rollback'
      readonly buildId: string
      readonly artifactHash: string
      readonly fromEnv?: EnvironmentName
      readonly actor: string
      readonly at: string
    }
  ): Promise<IEnvDeliveryMove> {
    /** Existing env state. */
    const state = (await tx.json<IEnvDeliveryState>(DeliveryKey.envs(prefix))) ?? {
      pointers: {},
      publicRead: {}
    }
    /** Next sequence number for `env`. */
    const nextSeq = (state.pointers[env]?.seq ?? 0) + 1
    /** Recorded move. */
    const move: IEnvDeliveryMove = {
      seq: nextSeq,
      action: input.action,
      buildId: input.buildId,
      artifactHash: input.artifactHash,
      ...(input.fromEnv === undefined ? {} : { fromEnv: input.fromEnv }),
      actor: input.actor,
      at: input.at
    }
    await tx.put(DeliveryKey.envHistory(prefix, env, nextSeq), move)
    await tx.put(DeliveryKey.envs(prefix), {
      pointers: {
        ...state.pointers,
        [env]: { buildId: input.buildId, artifactHash: input.artifactHash, seq: nextSeq }
      },
      publicRead: state.publicRead
    } satisfies IEnvDeliveryState)
    return move
  }
}
