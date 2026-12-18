/**
 * What a policy material may hold. The plugin list is the one presets offer and the checks come
 * from the rules unit `release-policy`, so a policy can only name things the release gate
 * enforces.
 */
import { type ILocalizedText, STARTER_PLUGINS } from '@migaia/part-host'
import type { EnvironmentName } from '@migaia/part-contract/commands'
import releasePolicy from '../../metadata/rules/release-policy.ts'
import { type IPluginChoiceGroup, PLUGIN_CHOICE_GROUPS } from '../presets/plugin-choices.ts'
import { ADMIN_STARTER_PLUGINS } from '../project-starter.ts'
import { OrgText } from '../text.ts'

/** Release checks the platform runs, named as in the rules unit. */
export type IPolicyCheck = keyof typeof releasePolicy.rules.checks

/** One check a policy form lists. */
export type IPolicyCheckChoice = {
  readonly id: IPolicyCheck
  readonly title: ILocalizedText
  readonly description: ILocalizedText
}

/** Checks a policy may require, in form order. */
export const POLICY_CHECKS: readonly IPolicyCheckChoice[] = (
  Object.keys(releasePolicy.rules.checks) as IPolicyCheck[]
)
  .filter((id) => releasePolicy.rules.checks[id].value)
  .map((id) => {
    const { title, description } = releasePolicy.rules.checks[id]
    return { id, title, description }
  })

/** Environments the required checks and the approval guard. */
export const GUARDED_ENVIRONMENTS = releasePolicy.rules.guardedEnvironments
  .value as readonly EnvironmentName[]

/** Whether a person may approve the release they asked for. */
export const APPROVE_OWN_REQUEST: boolean = releasePolicy.rules.approveOwnRequest.value

/** Checks by id. */
const CHECK_IDS: ReadonlySet<string> = new Set(POLICY_CHECKS.map((check) => check.id))

/** Plugins the platform puts into new projects by itself; no policy limits them. */
const BASE_PLUGINS: ReadonlySet<string> = new Set([...STARTER_PLUGINS, ...ADMIN_STARTER_PLUGINS])

/** Optional plugins a policy may list, by purpose. */
export const POLICY_PLUGIN_GROUPS: readonly IPluginChoiceGroup[] = PLUGIN_CHOICE_GROUPS.map(
  (group) => ({ ...group, plugins: group.plugins.filter(({ id }) => !BASE_PLUGINS.has(id)) })
).filter((group) => group.plugins.length > 0)

/** Ids of the optional plugins. */
const PLUGIN_IDS: ReadonlySet<string> = new Set(
  POLICY_PLUGIN_GROUPS.flatMap((group) => group.plugins.map((plugin) => plugin.id))
)

/** Name of each plugin and check a policy may list. */
const TITLES: ReadonlyMap<string, ILocalizedText> = new Map([
  ...POLICY_PLUGIN_GROUPS.flatMap((group) =>
    group.plugins.map((plugin): [string, ILocalizedText] => [plugin.id, plugin.title])
  ),
  ...POLICY_CHECKS.map((check): [string, ILocalizedText] => [check.id, check.title])
])

/** Name of plugin or check `id` as `{ title }`; nothing for one the platform does not offer. */
export function titleOf(id: string): { readonly title?: ILocalizedText } {
  /** Known name. */
  const title = TITLES.get(id)
  return title === undefined ? {} : { title }
}

/** Whether `id` is a check the platform runs. */
export function isPolicyCheck(id: string): id is IPolicyCheck {
  return CHECK_IDS.has(id)
}

/** Whether the platform enables plugin `id` by itself. */
export function isBasePlugin(id: string): boolean {
  return BASE_PLUGINS.has(id)
}

/** First value of policy `rules` nothing could enforce, with the field it is in. */
export function policyProblem(rules: {
  readonly allowedIntegrations?: readonly string[]
  readonly requiredChecks?: readonly string[]
}): { readonly path: string; readonly message: string } | undefined {
  /** Plugin the platform does not offer. */
  const plugin = rules.allowedIntegrations?.find((id) => !PLUGIN_IDS.has(id))
  if (plugin !== undefined) {
    return { path: 'source.allowedIntegrations', message: OrgText.policyPluginUnknown(plugin) }
  }
  /** Check the platform does not run. */
  const check = rules.requiredChecks?.find((id) => !CHECK_IDS.has(id))
  return check === undefined
    ? undefined
    : { path: 'source.requiredChecks', message: OrgText.policyCheckUnknown(check) }
}
