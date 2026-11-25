/**
 * Rules of state slice updates and step scheduling: `state.patch@1` operation shapes, one namespace
 * per patch, sync `update` derives, the index limit after a structural change, store action calls
 * and step `schedule` values. Every check reads the blueprint and catalog descriptions only, never
 * runtime state.
 */
import { catchEntries, eventEntries, type IEventEntry } from '../event-key.ts'
import { PlatformEffect } from '../platform-effects.ts'
import { isRecord } from '../record.ts'
import { defineRule, type IRuleContext } from '../rules.ts'
import {
  indexAfterStructural,
  isDeferredSchedule,
  patchNamespace,
  patchOperations,
  patchShapeBad,
  ScheduleProblem,
  scheduleProblem,
  STORE_ACTION_EFFECT_PREFIX
} from '../state-schedule.ts'
import { target } from './shared.ts'

/** Rule ids of this file, each also its issue message key; eight fixed ids. */
export const StateScheduleRule = {
  patchNamespace: 'state.patch-namespace',
  patchUpdateSync: 'state.patch-update-sync',
  patchIndexAfterStructural: 'state.patch-index-after-structural',
  patchOpShape: 'state.patch-op-shape',
  storeActionUnknown: 'state.store-action-unknown',
  scheduleLiteral: 'schedule.literal',
  scheduleOptions: 'schedule.options',
  scheduleSyncEffect: 'schedule.sync-effect'
} as const

/** One rule id of this file. */
export type IStateScheduleRule = (typeof StateScheduleRule)[keyof typeof StateScheduleRule]

/** Both built-in phases. */
const BOTH = ['authored', 'resolved'] as const

/** One effect step of a subscription chain with its issue path. */
export type IScheduledStep = {
  readonly handler: unknown
  readonly args: unknown
  readonly schedule: unknown
  readonly path: string
  readonly first: boolean
}

/**
 * Effect steps of one subscription in run order: the handler (its `schedule` is the
 * subscription's), each `then` step, then each `catch` step; paths join with `.`.
 */
export function scheduledSteps(entry: IEventEntry): IScheduledStep[] {
  /** Subscription of the entry. */
  const subscription = entry.subscription
  /** Steps with their issue paths. */
  const steps: IScheduledStep[] = [
    {
      handler: subscription.handler,
      args: subscription.args,
      schedule: subscription.schedule,
      path: entry.key,
      first: true
    }
  ]
  if (Array.isArray(subscription.then))
    subscription.then.forEach((step, position) =>
      steps.push({
        handler: step.handler,
        args: step.args,
        schedule: step.schedule,
        path: `${entry.key}.then.${position}`,
        first: false
      })
    )
  for (const { step, suffix } of catchEntries(subscription, '.'))
    steps.push({
      handler: step.handler,
      args: step.args,
      schedule: step.schedule,
      path: `${entry.key}.${suffix}`,
      first: false
    })
  return steps
}

/** Reports one issue of this file. */
function report(context: IRuleContext<unknown>, rule: IStateScheduleRule, path: string): void {
  context.report({ address: context.address as string, facet: 'events', path, messageKey: rule })
}

/** Every chain step of the node under check, across its subscriptions. */
function stepsOf(context: IRuleContext<unknown>): IScheduledStep[] {
  return eventEntries(target(context).node.facets?.events).flatMap(scheduledSteps)
}

/** `state.patch@1` steps of the node, each with its operations as written. */
function patchSteps(
  context: IRuleContext<unknown>
): { readonly step: IScheduledStep; readonly ops: readonly Readonly<Record<string, unknown>>[] }[] {
  return stepsOf(context)
    .filter((step) => step.handler === PlatformEffect.statePatch)
    .map((step) => ({ step, ops: patchOperations(step.args) }))
}

/** `state.patch-op-shape`: each literal operation's fields fit its kind. */
function checkOpShape(context: IRuleContext<unknown>): void {
  for (const { step } of patchSteps(context)) {
    /** Authored ops list. */
    const ops = isRecord(step.args) ? step.args.ops : undefined
    if (!Array.isArray(ops) || ops.length === 0) {
      report(context, StateScheduleRule.patchOpShape, `${step.path}.args.ops`)
      continue
    }
    ops.forEach((op: unknown, index: number) => {
      if (patchShapeBad(op))
        report(context, StateScheduleRule.patchOpShape, `${step.path}.args.ops.${index}`)
    })
  }
}

/** `state.patch-namespace`: every literal target of one patch is in one namespace. */
function checkNamespace(context: IRuleContext<unknown>): void {
  for (const { step, ops } of patchSteps(context)) {
    /** Namespaces of the literal targets. */
    const namespaces = new Set<string>()
    for (const op of ops) {
      /** Namespace of the target. */
      const namespace = patchNamespace(op.path)
      if (namespace !== undefined) namespaces.add(namespace)
    }
    if (namespaces.size > 1)
      report(context, StateScheduleRule.patchNamespace, `${step.path}.args.ops`)
  }
}

/** `state.patch-update-sync`: a functional update names a sync derive. */
function checkUpdateSync(context: IRuleContext<unknown>): void {
  for (const { step, ops } of patchSteps(context))
    ops.forEach((op, index) => {
      /** Derive id of the update. */
      const derive = isRecord(op.update) ? op.update.derive : undefined
      if (typeof derive === 'string' && context.catalog.get(derive)?.async === true)
        report(context, StateScheduleRule.patchUpdateSync, `${step.path}.args.ops.${index}.update`)
    })
}

/** `state.patch-index-after-structural`: no index after a structural change. */
function checkIndexAfterStructural(context: IRuleContext<unknown>): void {
  for (const { step, ops } of patchSteps(context)) {
    /** First offending operation. */
    const index = indexAfterStructural(ops)
    if (index !== undefined)
      report(context, StateScheduleRule.patchIndexAfterStructural, `${step.path}.args.ops.${index}`)
  }
}

/** `state.store-action-unknown`: a `store.` handler names an action effect the catalog has. */
function checkStoreAction(context: IRuleContext<unknown>): void {
  for (const step of stepsOf(context))
    if (
      typeof step.handler === 'string' &&
      step.handler.startsWith(STORE_ACTION_EFFECT_PREFIX) &&
      context.catalog.get(step.handler)?.kind !== 'effect'
    )
      report(context, StateScheduleRule.storeActionUnknown, step.path)
}

/** `schedule.literal` and `schedule.options`: a step's `schedule` is a valid literal. */
function checkScheduleValue(context: IRuleContext<unknown>, problem: ScheduleProblem): void {
  for (const step of stepsOf(context))
    if (scheduleProblem(step.schedule) === problem)
      report(
        context,
        problem === ScheduleProblem.literal
          ? StateScheduleRule.scheduleLiteral
          : StateScheduleRule.scheduleOptions,
        `${step.path}.schedule`
      )
}

/** `schedule.sync-effect`: a `sync: true` subscription's handler step is not deferred. */
function checkSyncEffect(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events))
    if (entry.subscription.sync === true && isDeferredSchedule(entry.subscription.schedule))
      report(context, StateScheduleRule.scheduleSyncEffect, `${entry.key}.schedule`)
}

/** Builds one part-scope error rule of this file. */
function partRule(id: IStateScheduleRule, check: (context: IRuleContext<unknown>) => void) {
  return defineRule({ id, scope: 'part', phase: BOTH, severity: 'error', check })
}

/** State slice update and scheduling rules; eight rules in total. */
export const stateScheduleRules = [
  partRule(StateScheduleRule.patchNamespace, checkNamespace),
  partRule(StateScheduleRule.patchUpdateSync, checkUpdateSync),
  partRule(StateScheduleRule.patchIndexAfterStructural, checkIndexAfterStructural),
  partRule(StateScheduleRule.patchOpShape, checkOpShape),
  partRule(StateScheduleRule.storeActionUnknown, checkStoreAction),
  partRule(StateScheduleRule.scheduleLiteral, (context) =>
    checkScheduleValue(context, ScheduleProblem.literal)
  ),
  partRule(StateScheduleRule.scheduleOptions, (context) =>
    checkScheduleValue(context, ScheduleProblem.options)
  ),
  partRule(StateScheduleRule.scheduleSyncEffect, checkSyncEffect)
]
