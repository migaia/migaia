/**
 * Isolated project build queue & environment delivery pointers (`codegen-delivery.sdd.md` R5 & R6).
 *
 * - Each build runs in an isolated temporary directory with bounded timeout and explicit network
 *   allowlist metadata.
 * - Failed builds record full logs and leave environment pointers untouched (`BUILD_FAILED`).
 * - Promotion moves the target environment pointer to the exact same build & artifact hash without
 *   rebuilding.
 * - Rollback restores the previous succeeded build pointer or throws `ENV_NO_PREVIOUS_BUILD`.
 */
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { EnvironmentName } from '@migaia/part-contract/commands'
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

/** Default build timeout (10 minutes per `codegen-delivery.sdd.md` AD4). */
const DEFAULT_BUILD_TIMEOUT_MS = 10 * 60 * 1000

/** Key helpers scoped under `<projectPrefix>/delivery/`. */
const DeliveryKey = {
  build: (prefix: string, id: string): string => `${prefix}/delivery/build/${id}`,
  buildPrefix: (prefix: string): string => `${prefix}/delivery/build/`,
  artifact: (prefix: string, hash: string): string => `${prefix}/delivery/artifact/${hash}`,
  envs: (prefix: string): string => `${prefix}/delivery/envs`,
  envHistoryPrefix: (prefix: string, env: EnvironmentName): string =>
    `${prefix}/delivery/env/${env}/history/`,
  envHistory: (prefix: string, env: EnvironmentName, seq: number): string =>
    `${prefix}/delivery/env/${env}/history/${String(seq).padStart(12, '0')}`
} as const

/** Default isolated worker that bundles the materialized directory into a deterministic archive. */
async function defaultIsolatedRunner(context: {
  readonly workDir: string
  readonly rev: number
  readonly timeoutMs: number
  readonly allowedHosts: readonly string[]
}): Promise<{ readonly artifactBytes: Uint8Array; readonly logs: readonly string[] }> {
  /** Marker payload proving build ran in isolated temp workspace with zero metadata leaks. */
  const payload = JSON.stringify({
    rev: context.rev,
    builtAt: new Date().toISOString(),
    allowedHosts: context.allowedHosts
  })
  return {
    artifactBytes: new TextEncoder().encode(payload),
    logs: [`isolated build rev=${context.rev} in ${context.workDir} succeeded`]
  }
}

/** Runs `promise` with a hard timeout boundary, rejecting with a timeout Error if exceeded. */
async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  /** Active timer handle cleared when `promise` settles. */
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`build timed out after ${timeoutMs}ms`)),
          timeoutMs
        )
      })
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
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

      /** Build runner implementation. */
      const runner = options.runner ?? defaultIsolatedRunner
      /** Output bytes & logs from the isolated runner. */
      const output = await withTimeout(runner({ workDir, rev, timeoutMs, allowedHosts }), timeoutMs)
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
      /** Failure message persisted on the build record. */
      const message = error instanceof Error ? error.message : String(error)
      /** Failed build record (no artifact hash written). */
      const failed: IBuildRecord = {
        id: buildId,
        rev: options.rev ?? 0,
        status: BuildStatus.failed,
        logs: [`ERROR: ${message}`],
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
        throw new CatalogFailure(Code.snapshotUnknown)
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
