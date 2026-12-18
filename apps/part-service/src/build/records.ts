/** Stored records of project builds and environment pointers, and the keys they are under. */
import type { EnvironmentName } from '@migaia/part-contract/commands'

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
  /** What the project check saw, for release policies; absent when no project was checked. */
  readonly checked?: {
    /** Project revision the build was made from. */
    readonly rev: number
    /** Plugins the project enables. */
    readonly plugins: readonly string[]
    /** Number of warnings. */
    readonly warnings: number
  }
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
