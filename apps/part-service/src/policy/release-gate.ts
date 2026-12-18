/**
 * Policies as rules: what the `policy` materials above a project forbid. Policies of the platform,
 * organization, workspace and project apply together and each can only add limits, so nobody lifts
 * a company rule from a project. Every reason names the policy it comes from.
 */
import type { ILocalizedText } from '@migaia/part-host'
import type { EnvironmentName } from '@migaia/part-contract/commands'
import { type IBuildRecord, type IEnvDeliveryMove, DeliveryKey } from '../build/records.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { policyRecords, type IPolicyGovernanceConfig } from '../governance.ts'
import { prefixOf, type IProjectRef } from '../project-core.ts'
import { ProjectTreeStore } from '../project-tree/index.ts'
import type { ICatalogKv } from '../store.ts'
import { ApprovalStatus, type IApprovalRecord, approvalKey } from './approvals.ts'
import {
  GUARDED_ENVIRONMENTS,
  isBasePlugin,
  isPolicyCheck,
  titleOf,
  type IPolicyCheck
} from './options.ts'

/** Why a policy refuses something. */
export const BlockerCode = {
  /** The project enables a plugin the policy leaves out. */
  pluginNotAllowed: 'pluginNotAllowed',
  /** A required check does not hold for the build. */
  checkFailed: 'checkFailed',
  /** The policy requires a check this platform does not run. */
  checkUnknown: 'checkUnknown',
  /** There is no build of the release with recorded check results; build again. */
  noCheckedBuild: 'noCheckedBuild',
  /** Nobody asked for the approval the policy requires. */
  approvalNeeded: 'approvalNeeded',
  /** An administrator has not decided yet. */
  approvalPending: 'approvalPending',
  /** An administrator refused this build. */
  approvalRejected: 'approvalRejected',
  /** The person who asked for approval tried to decide. */
  ownRequest: 'ownRequest'
} as const

/** Value union of `BlockerCode`. */
export type BlockerCode = keyof typeof BlockerCode

/** One refusal, with the name of the policy it comes from. */
export type IBlocker = {
  readonly code: BlockerCode
  readonly policy?: string
  readonly plugin?: string
  readonly check?: string
  /** Name of the plugin or check for a person to read. */
  readonly title?: ILocalizedText
}

/** Project a policy reaches; a project being created has no record yet. */
type IPolicyTarget = Pick<IProjectRef, 'tenant' | 'workspace' | 'project'>

/** One policy with its name. */
type IPolicy = { readonly name: string; readonly rules: IPolicyGovernanceConfig }

/** What the checks look at, read once for all builds of a project. */
type IReleaseState = {
  readonly headRev: number
  /** Builds that have been on staging. */
  readonly staged: ReadonlySet<string>
}

/** Project source trees. */
const tree = new ProjectTreeStore()

/** Whether each check holds for `build`. */
const CHECKS: Readonly<
  Record<
    IPolicyCheck,
    (build: IBuildRecord & Required<Pick<IBuildRecord, 'checked'>>, state: IReleaseState) => boolean
  >
> = {
  noWarnings: (build) => build.checked.warnings === 0,
  stagedFirst: (build, state) => state.staged.has(build.id),
  latestRevision: (build, state) => build.checked.rev === state.headRev
}

/** Throws the refusal `blockers` when there is any. */
function refuse(blockers: readonly IBlocker[]): void {
  if (blockers.length > 0) throw new CatalogFailure(Code.policyRefused, { extra: { blockers } })
}

/** Policies above `target`, from the platform down to the project. */
async function policiesOf(kv: ICatalogKv, target: IPolicyTarget): Promise<readonly IPolicy[]> {
  /** Stored policy assets. */
  const records = await policyRecords(kv, target.tenant, target.workspace, target.project)
  return records.map((record) => ({ name: record.name, rules: record.extracted }))
}

/** Plugins of `plugins` some policy leaves out, each with the first policy that does. */
function pluginBlockers(
  policies: readonly IPolicy[],
  plugins: readonly string[]
): readonly IBlocker[] {
  /** Policies that limit plugins; an empty list limits nothing. */
  const limits = policies
    .filter(({ rules }) => (rules.allowedIntegrations?.length ?? 0) > 0)
    .map(({ name, rules }) => ({ name, allowed: new Set(rules.allowedIntegrations) }))
  /** Found refusals. */
  const blockers: IBlocker[] = []
  for (const plugin of plugins) {
    if (isBasePlugin(plugin)) continue
    /** First policy without the plugin. */
    const limit = limits.find(({ allowed }) => !allowed.has(plugin))
    if (limit !== undefined)
      blockers.push({
        code: BlockerCode.pluginNotAllowed,
        plugin,
        ...titleOf(plugin),
        policy: limit.name
      })
  }
  return blockers
}

/** Required checks of `policies` with the first policy that requires each. */
function requiredChecks(policies: readonly IPolicy[]): ReadonlyMap<string, string> {
  /** Policy name by check. */
  const checks = new Map<string, string>()
  for (const { name, rules } of policies)
    for (const check of rules.requiredChecks ?? []) if (!checks.has(check)) checks.set(check, name)
  return checks
}

/** Refusal while the approval `policy` requires is missing; nothing once it is given. */
function approvalBlocker(
  policy: string,
  approval: IApprovalRecord | undefined
): IBlocker | undefined {
  if (approval?.status === ApprovalStatus.approved) return undefined
  if (approval === undefined) return { code: BlockerCode.approvalNeeded, policy }
  return {
    code:
      approval.status === ApprovalStatus.rejected
        ? BlockerCode.approvalRejected
        : BlockerCode.approvalPending,
    policy
  }
}

/** First policy with a rule for releases to `env`. */
function firstLimit(policies: readonly IPolicy[], env: EnvironmentName): IPolicy | undefined {
  /** Whether checks and approval guard the environment. */
  const guarded = GUARDED_ENVIRONMENTS.includes(env)
  return policies.find(
    ({ rules }) =>
      (rules.allowedIntegrations?.length ?? 0) > 0 ||
      (guarded && ((rules.requiredChecks?.length ?? 0) > 0 || rules.requireShipApproval === true))
  )
}

/** Why `policies` keep `build` off `env`. */
function releaseBlockers(
  policies: readonly IPolicy[],
  env: EnvironmentName,
  build: IBuildRecord | undefined,
  state: IReleaseState,
  approval: IApprovalRecord | undefined
): readonly IBlocker[] {
  /** Policy that limits the release at all. */
  const limit = firstLimit(policies, env)
  if (limit === undefined) return []
  if (build?.checked === undefined)
    return [{ code: BlockerCode.noCheckedBuild, policy: limit.name }]
  /** Found refusals, plugins first. */
  const blockers = [...pluginBlockers(policies, build.checked.plugins)]
  if (!GUARDED_ENVIRONMENTS.includes(env)) return blockers
  /** The build with its recorded results. */
  const checked = { ...build, checked: build.checked }
  for (const [check, policy] of requiredChecks(policies)) {
    if (!isPolicyCheck(check)) blockers.push({ code: BlockerCode.checkUnknown, check, policy })
    else if (!CHECKS[check](checked, state))
      blockers.push({ code: BlockerCode.checkFailed, check, ...titleOf(check), policy })
  }
  /** First policy that requires an approval. */
  const approver = policies.find(({ rules }) => rules.requireShipApproval === true)
  /** Refusal while the approval is missing. */
  const missing = approver === undefined ? undefined : approvalBlocker(approver.name, approval)
  if (missing !== undefined) blockers.push(missing)
  return blockers
}

/** State the checks of the project at `prefix` look at. */
async function releaseState(kv: ICatalogKv, prefix: string): Promise<IReleaseState> {
  /** Moves of the staging environment. */
  const moves = await kv.scan<IEnvDeliveryMove>(DeliveryKey.envHistoryPrefix(prefix, 'staging'))
  return {
    headRev: (await tree.readHead(kv, prefix)).rev,
    staged: new Set(moves.map(({ value }) => value.buildId))
  }
}

/** Refuses `plugins` in project `target` when a policy leaves one out. */
export async function assertPluginsAllowed(
  kv: ICatalogKv,
  target: IPolicyTarget,
  plugins: readonly string[]
): Promise<void> {
  refuse(pluginBlockers(await policiesOf(kv, target), plugins))
}

/** Refuses a release of `build` to `env` a policy holds back; undefined is a release without one. */
export async function assertReleaseAllowed(
  kv: ICatalogKv,
  ref: IProjectRef,
  env: EnvironmentName,
  build: IBuildRecord | undefined
): Promise<void> {
  /** Policies above the project. */
  const policies = await policiesOf(kv, ref)
  if (firstLimit(policies, env) === undefined) return
  /** Project key prefix. */
  const prefix = prefixOf(ref)
  /** Approval of this build. */
  const approval =
    build === undefined
      ? undefined
      : await kv.json<IApprovalRecord>(approvalKey(prefix, env, build.id))
  refuse(releaseBlockers(policies, env, build, await releaseState(kv, prefix), approval))
}

/** Refusals of every build of a project for `env`, by build id; builds without any are left out. */
export async function blockersOfBuilds(
  kv: ICatalogKv,
  ref: IProjectRef,
  env: EnvironmentName,
  builds: readonly IBuildRecord[],
  approvals: Readonly<Record<string, IApprovalRecord>>
): Promise<Readonly<Record<string, readonly IBlocker[]>>> {
  /** Policies above the project. */
  const policies = await policiesOf(kv, ref)
  if (firstLimit(policies, env) === undefined) return {}
  /** State shared by all builds. */
  const state = await releaseState(kv, prefixOf(ref))
  /** Refusals by build id. */
  const found: Record<string, readonly IBlocker[]> = {}
  for (const build of builds) {
    /** Refusals of this build. */
    const blockers = releaseBlockers(policies, env, build, state, approvals[build.id])
    if (blockers.length > 0) found[build.id] = blockers
  }
  return found
}
