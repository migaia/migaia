/** HTTP handlers of policies: what a policy may hold, and asking for and deciding on a release. */
import type { IAuditTarget } from '@migaia/part-contract'
import type { EnvironmentName } from '@migaia/part-contract/commands'
import { type IBuildRecord, BuildStatus, DeliveryKey } from '../build/records.ts'
import {
  inputIssue,
  ok,
  parseEnvName,
  readJsonObject,
  unwrapCommandPayload
} from '../byte-routes-helpers.ts'
import type { IByteContext } from '../command-http.ts'
import type { IPermissionGate } from '../commands/engine.ts'
import { CatalogFailure } from '../failure.ts'
import { prefixOf, type IProjectRef } from '../project-core.ts'
import type { IProjectRecord } from '../records.ts'
import type { ScopeQueue } from '../scope-queue.ts'
import type { CatalogStore, ICatalogKv } from '../store.ts'
import { OrgText } from '../text.ts'
import {
  approvalsOf,
  decideApproval,
  requestApproval,
  type IApprovalPlace,
  type IApprovalRecord
} from './approvals.ts'
import { GUARDED_ENVIRONMENTS, POLICY_CHECKS, POLICY_PLUGIN_GROUPS } from './options.ts'
import { blockersOfBuilds, type IBlocker } from './release-gate.ts'

/** Collaborators of `PolicyRoutes`. */
export type IPolicyRoutesDeps = {
  readonly store: CatalogStore
  readonly queue: ScopeQueue
  readonly gate: IPermissionGate
  readonly admitWrite: (context: IByteContext) => void
  readonly assertProjectActive: (kv: ICatalogKv, prefix: string) => Promise<IProjectRecord>
  readonly recordAudit: (
    ref: IProjectRef,
    context: IByteContext,
    command: string,
    targets: readonly IAuditTarget[]
  ) => Promise<void>
}

/** What stands between the builds of a project and one guarded environment. */
export type IReleaseGate = {
  readonly env: EnvironmentName
  /** Refusals by build id; a build that may be released has no entry. */
  readonly blockers: Readonly<Record<string, readonly IBlocker[]>>
  /** Approvals by build id. */
  readonly approvals: Readonly<Record<string, IApprovalRecord>>
  /** Whether the caller may approve or refuse. */
  readonly canDecide: boolean
}

/** The release an approval command names. */
type IApprovalTarget = {
  readonly ref: IProjectRef
  readonly place: IApprovalPlace
  readonly payload: Readonly<Record<string, unknown>>
  readonly note: string
}

/** Reads `{ project, env, buildId, note }` of an approval command. */
async function approvalTarget(context: IByteContext): Promise<IApprovalTarget> {
  /** Command input. */
  const payload = unwrapCommandPayload(await readJsonObject(context.request))
  if (typeof payload.project !== 'string' || payload.project === '')
    throw inputIssue('project', 'project id is required')
  if (typeof payload.buildId !== 'string' || payload.buildId === '')
    throw inputIssue('buildId', 'buildId is required')
  /** Environment to release to. */
  const env = parseEnvName(payload.env, 'env')
  if (!GUARDED_ENVIRONMENTS.includes(env)) throw inputIssue('env', OrgText.approvalEnvironment)
  /** Project of the build. */
  const ref: IProjectRef = {
    tenant: context.params.tenant as string,
    workspace: context.params.workspace as string,
    project: payload.project
  }
  return {
    ref,
    place: { prefix: prefixOf(ref), env, buildId: payload.buildId },
    payload,
    note: typeof payload.note === 'string' ? payload.note.trim() : ''
  }
}

/** Person behind the request, as the approval names them. */
function personOf(context: IByteContext) {
  return { id: context.principal.id, name: context.principal.actor }
}

/** Handles policy options and release approvals. */
export class PolicyRoutes {
  /** Collaborators injected from `ProjectBytes`. */
  readonly #deps: IPolicyRoutesDeps

  /** Binds the handlers to `deps`. */
  constructor(deps: IPolicyRoutesDeps) {
    this.#deps = deps
  }

  /** `POST /t/:t/cmd/policy.options`: plugins and checks a policy may name. */
  async options(context: IByteContext): Promise<Response> {
    await readJsonObject(context.request, true)
    /** Everything a policy form lists. */
    const output = {
      groups: POLICY_PLUGIN_GROUPS,
      checks: POLICY_CHECKS,
      productionEnvironments: GUARDED_ENVIRONMENTS
    }
    return ok({ output, ...output })
  }

  /** What policies still ask before the builds of `ref` may reach the first guarded environment. */
  async gateOf(context: IByteContext, ref: IProjectRef): Promise<IReleaseGate | undefined> {
    /** Guarded environment; undefined when the rules guard none. */
    const env = GUARDED_ENVIRONMENTS[0]
    if (env === undefined) return undefined
    /** Project key prefix. */
    const prefix = prefixOf(ref)
    /** Store reads. */
    const kv = this.#deps.store.kv
    /** Stored builds and approvals. */
    const [builds, approvals] = await Promise.all([
      kv.scan<IBuildRecord>(DeliveryKey.buildPrefix(prefix)),
      approvalsOf(kv, prefix, env)
    ])
    /** Builds that could be released. */
    const succeeded = builds
      .map(({ value }) => value)
      .filter((build) => build.status === BuildStatus.succeeded)
    /** Whether the caller administers the workspace. */
    const admin = await this.#deps.gate.check(
      kv,
      context.principal,
      { kind: 'workspace', access: 'admin' },
      {
        level: 'workspace',
        tenant: ref.tenant,
        workspace: ref.workspace,
        command: 'deliveryDecideApprovalCmd'
      },
      {}
    )
    return {
      env,
      blockers: await blockersOfBuilds(kv, ref, env, succeeded, approvals),
      approvals,
      canDecide: admin.ok
    }
  }

  /** `POST /t/:t/w/:w/cmd/delivery.requestApproval`: asks for approval of one build. */
  async request(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    /** Named release. */
    const { ref, place, note } = await approvalTarget(context)
    /** Right to release to the environment, which asking needs too. */
    const allowed = await this.#deps.gate.check(
      this.#deps.store.kv,
      context.principal,
      { kind: 'release' },
      {
        level: 'workspace',
        tenant: ref.tenant,
        workspace: ref.workspace,
        command: 'deliveryRequestApprovalCmd'
      },
      { project: ref.project, env: place.env }
    )
    if (!allowed.ok) throw new CatalogFailure(allowed.code)
    return this.#commit(context, ref, place, 'delivery.requestApproval', (tx) =>
      requestApproval(tx, place, personOf(context), note, context.now())
    )
  }

  /** `POST /t/:t/w/:w/cmd/delivery.decideApproval`: approves or refuses a request. */
  async decide(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    /** Named release and the decision. */
    const { ref, place, payload, note } = await approvalTarget(context)
    if (typeof payload.approved !== 'boolean')
      throw inputIssue('approved', 'approved must be true or false')
    /** Decision. */
    const decision = { approved: payload.approved, note }
    return this.#commit(context, ref, place, 'delivery.decideApproval', (tx) =>
      decideApproval(tx, place, personOf(context), decision, context.now())
    )
  }

  /** Runs `change` in the project queue and one transaction, audits it and answers the approval. */
  async #commit(
    context: IByteContext,
    ref: IProjectRef,
    place: IApprovalPlace,
    command: string,
    change: (tx: ICatalogKv) => Promise<IApprovalRecord>
  ): Promise<Response> {
    await this.#deps.assertProjectActive(this.#deps.store.kv, place.prefix)
    /** Stored approval. */
    const approval = await this.#deps.queue.run([place.prefix], () =>
      this.#deps.store.transaction(change)
    )
    await this.#deps.recordAudit(ref, context, command, [
      { env: place.env },
      { module: place.buildId }
    ])
    return ok({ output: { approval }, approval })
  }
}
