/**
 * Values the service follows. The steps, refusals, times and limits are rules units in
 * `metadata/rules`, where each has a name, limits and an address; this module is the one place the
 * service reads them, with times in milliseconds.
 */
import { type IRule, ruleValues } from '@migaia/part-host'
import organizationRemoval from '../metadata/rules/organization-removal.ts'
import projectRemoval from '../metadata/rules/project-removal.ts'
import removal from '../metadata/rules/removal.ts'
import serviceLimits from '../metadata/rules/service-limits.ts'
import signIn from '../metadata/rules/sign-in.ts'
import workspaceRemoval from '../metadata/rules/workspace-removal.ts'

/** Milliseconds of one second, minute, hour and day. */
export const Time = { second: 1000, minute: 60000, hour: 3600000, day: 86400000 } as const

/** How long something deleted is kept and how often the purge runs. */
export const REMOVAL = ruleValues(removal)

/** Rates, times and sizes of the service. */
export const LIMITS = ruleValues(serviceLimits)

/** Sign-in and invitation times. */
export const SIGN_IN = ruleValues(signIn)

/** Refusals and steps of deleting, restoring and purging a workspace. */
export const WORKSPACE_REMOVAL = listsOf(workspaceRemoval.rules)

/** Refusals and steps of deleting, restoring and purging a project. */
export const PROJECT_REMOVAL = listsOf(projectRemoval.rules)

/** Refusals and steps of deleting an organization. */
export const ORGANIZATION_REMOVAL = listsOf(organizationRemoval.rules)

/** One rule that lists steps or refusals by name. */
type IListRule = IRule & {
  readonly value: readonly string[]
  readonly options: readonly string[]
}

/** The list rules of an action, such as `refuse` and `steps`. */
type IActionRules = { readonly [list: string]: IListRule }

/** Names of each list, typed as the names its rule allows. */
type IActionLists<R> = {
  readonly [A in keyof R]: {
    readonly [L in keyof R[A]]: R[A][L] extends { readonly options: readonly (infer N)[] }
      ? readonly N[]
      : never
  }
}

/** Lists of every action, with the rule's allowed names as their type; `partom check` proves them. */
function listsOf<R extends { readonly [action: string]: IActionRules }>(rules: R): IActionLists<R> {
  return ruleValues({ rules }) as unknown as IActionLists<R>
}

/** One step or refusal of an action; a refusal throws. */
export type IStep<C> = (context: C) => unknown

/** The function behind each name a list may hold. */
export type IStepTable<N extends string, C> = Readonly<Record<N, IStep<C>>>

/** Runs the named steps in order, each after the one before has finished. */
export async function runSteps<N extends string, C>(
  names: readonly N[],
  table: IStepTable<N, C>,
  context: C
): Promise<void> {
  for (const name of names) await table[name](context)
}
