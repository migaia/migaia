/**
 * Parameters of a project fragment: the props of its root part it can still promote to parameters,
 * and the `props` map after adding or removing one parameter. The fragments view lists them and
 * `set-fragment-params` writes the next map.
 */
import { defineHelper } from '@migaia/part-host'
import {
  fragmentParamCandidates,
  fragmentParamsWith,
  fragmentParamsWithout,
  type IFragmentParam
} from '@migaia/part-plugin-studio'
import type { IState, IStateFragment } from '../types.ts'
import { buildPartLookup, lookupPart } from './tree.ts'

/** A parameter change of the fragment editor: the root prop to add, or the parameter to remove. */
export type IFragmentParamsChange = { readonly add: string } | { readonly remove: string }

/** Project fragment `id`; library and plugin fragments belong to their package and are skipped. */
export function projectFragment(
  state: IState | undefined,
  id: string | undefined
): IStateFragment | undefined {
  if (id === undefined) return undefined
  return state?.fragments?.find((fragment) => fragment.id === id && fragment.origin === 'project')
}

/** Props of the root part of `fragment` that are not parameters yet, with their parameter type. */
export function fragmentCandidates(
  state: IState | undefined,
  fragment: IStateFragment
): IFragmentParam[] {
  /** Root node of the fragment. */
  const root = fragment.definition.root
  /** Part of the root, from the scanned part units. */
  const rootPart =
    root?.part === undefined
      ? undefined
      : lookupPart(buildPartLookup(state?.units ?? []), root.part)
  return fragmentParamCandidates(
    (rootPart?.config as { readonly props?: Readonly<Record<string, unknown>> } | undefined)?.props,
    root?.props,
    fragment.definition.props
  )
}

/**
 * Next `props` map of fragment `id` after `change`: `null` once no parameter is left, `undefined`
 * when the fragment is not a project fragment or the added prop is not a candidate.
 */
export function nextFragmentParams(
  state: IState | undefined,
  id: string,
  change: IFragmentParamsChange
): Readonly<Record<string, string>> | null | undefined {
  /** Fragment being edited. */
  const fragment = projectFragment(state, id)
  if (fragment === undefined) return undefined
  /** Current parameters. */
  const params = fragment.definition.props ?? {}
  if ('remove' in change) return fragmentParamsWithout(params, change.remove)
  /** Candidate being added. */
  const candidate = fragmentCandidates(state, fragment).find((c) => c.name === change.add)
  return candidate === undefined
    ? undefined
    : fragmentParamsWith(params, candidate.name, candidate.type)
}

export default defineHelper({})
