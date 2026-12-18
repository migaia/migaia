/**
 * Approvals of releases. One record per environment and build: someone who may release asks, an
 * administrator decides, and the answer holds for that build only. A refused build can be asked for
 * again, which starts over.
 */
import type { EnvironmentName } from '@migaia/part-contract/commands'
import { type IBuildRecord, BuildStatus, DeliveryKey } from '../build/records.ts'
import { CatalogFailure, Code } from '../failure.ts'
import type { ICatalogKv } from '../store.ts'
import { APPROVE_OWN_REQUEST } from './options.ts'

/** State of an approval. */
export const ApprovalStatus = {
  requested: 'requested',
  approved: 'approved',
  rejected: 'rejected'
} as const

/** Value union of `ApprovalStatus`. */
export type ApprovalStatus = keyof typeof ApprovalStatus

/** Person who asked or decided. */
export type IApprovalPerson = { readonly id: string; readonly name: string }

/** Stored approval of one build for one environment. */
export type IApprovalRecord = {
  readonly buildId: string
  readonly env: EnvironmentName
  readonly status: ApprovalStatus
  readonly requestedBy: string
  readonly requestedByName: string
  readonly requestedAt: string
  readonly note: string
  readonly decidedBy?: string
  readonly decidedByName?: string
  readonly decidedAt?: string
  readonly decisionNote?: string
}

/** Where an approval is, in the project at `prefix`. */
export type IApprovalPlace = {
  readonly prefix: string
  readonly env: EnvironmentName
  readonly buildId: string
}

/** Prefix of the approvals of one environment. */
function approvalPrefix(prefix: string, env: EnvironmentName): string {
  return `${prefix}/delivery/approval/${env}/`
}

/** Key of the approval of `buildId` for `env`. */
export function approvalKey(prefix: string, env: EnvironmentName, buildId: string): string {
  return `${approvalPrefix(prefix, env)}${buildId}`
}

/** Approvals of `env` by build id. */
export async function approvalsOf(
  kv: ICatalogKv,
  prefix: string,
  env: EnvironmentName
): Promise<Readonly<Record<string, IApprovalRecord>>> {
  /** Stored approvals. */
  const rows = await kv.scan<IApprovalRecord>(approvalPrefix(prefix, env))
  return Object.fromEntries(rows.map(({ value }) => [value.buildId, value]))
}

/** Asks for approval of a succeeded build; an open or given approval stays as it is. */
export async function requestApproval(
  tx: ICatalogKv,
  place: IApprovalPlace,
  by: IApprovalPerson,
  note: string,
  now: string
): Promise<IApprovalRecord> {
  /** Build to release. */
  const build = await tx.json<IBuildRecord>(DeliveryKey.build(place.prefix, place.buildId))
  if (build?.status !== BuildStatus.succeeded) throw new CatalogFailure(Code.artifactNotFound)
  /** Key of the record. */
  const key = approvalKey(place.prefix, place.env, place.buildId)
  /** Earlier request. */
  const before = await tx.json<IApprovalRecord>(key)
  if (before !== undefined && before.status !== ApprovalStatus.rejected) return before
  /** New request. */
  const record: IApprovalRecord = {
    buildId: place.buildId,
    env: place.env,
    status: ApprovalStatus.requested,
    requestedBy: by.id,
    requestedByName: by.name,
    requestedAt: now,
    note
  }
  await tx.put(key, record)
  return record
}

/** Approves or refuses an open request; the person who asked cannot decide. */
export async function decideApproval(
  tx: ICatalogKv,
  place: IApprovalPlace,
  by: IApprovalPerson,
  decision: { readonly approved: boolean; readonly note: string },
  now: string
): Promise<IApprovalRecord> {
  /** Key of the record. */
  const key = approvalKey(place.prefix, place.env, place.buildId)
  /** Open request. */
  const before = await tx.json<IApprovalRecord>(key)
  if (before?.status !== ApprovalStatus.requested) throw new CatalogFailure(Code.scopeNotFound)
  if (before.requestedBy === by.id && !APPROVE_OWN_REQUEST)
    throw new CatalogFailure(Code.policyRefused, { extra: { blockers: [{ code: 'ownRequest' }] } })
  /** Decided request. */
  const record: IApprovalRecord = {
    ...before,
    status: decision.approved ? ApprovalStatus.approved : ApprovalStatus.rejected,
    decidedBy: by.id,
    decidedByName: by.name,
    decidedAt: now,
    decisionNote: decision.note
  }
  await tx.put(key, record)
  return record
}
