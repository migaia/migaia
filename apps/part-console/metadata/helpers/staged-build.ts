/** The build the promote button would send to production, and what policies say about it. */
import { defineHelper } from '@migaia/part-host'
import { blockersOf, type IPolicyBlocker } from './policy-blockers.ts'

/** Approval of a build, as the service stores it. */
export type IReleaseApproval = {
  readonly status?: string
  readonly requestedBy?: string
  readonly requestedByName?: string
  readonly note?: string
  readonly decidedByName?: string
  readonly decisionNote?: string
}

/** The staged build and its policy state. */
export type IStagedBuild = {
  readonly id: string
  /** Whether production already runs it. */
  readonly isLive: boolean
  readonly blockers: readonly IPolicyBlocker[]
  readonly approval?: IReleaseApproval
  /** Whether the reader administers the workspace. */
  readonly isAdmin: boolean
}

/** Build on staging among the catalog's builds; undefined while staging serves none. */
export function stagedBuildOf(
  catalog: Readonly<Record<string, unknown>>
): IStagedBuild | undefined {
  /** Builds, newest first. */
  const builds = Array.isArray(catalog.builds)
    ? (catalog.builds as readonly Record<string, unknown>[])
    : []
  /** Build the staging pointer names. */
  const build = builds.find((entry) => Array.isArray(entry.envs) && entry.envs.includes('staging'))
  if (build === undefined) return undefined
  /** Policy state. */
  const gate = (build.gate ?? {}) as Readonly<Record<string, unknown>>
  return {
    id: String(build.id),
    isLive: (build.envs as readonly unknown[]).includes('prod'),
    blockers: blockersOf(gate.blockers),
    ...(gate.approval === undefined ? {} : { approval: gate.approval as IReleaseApproval }),
    isAdmin: gate.canDecide === true
  }
}

export default defineHelper({})
