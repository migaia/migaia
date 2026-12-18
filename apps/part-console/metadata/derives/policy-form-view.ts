/** Policy form: the plugins and release checks to choose from, ticked as the draft says. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { checkItem, groupTitle } from '../helpers/plugin-checklist.ts'
import type { IPresetPlugin, IPresetPluginGroup } from '../helpers/preset-plugins.ts'
import { tConsole } from '../messages/console.ts'

/** What `policy.options` offers. */
type IPolicyOptions = {
  readonly groups?: readonly IPresetPluginGroup[]
  readonly checks?: readonly IPresetPlugin[]
}

/** Text entries of list `value`. */
function textsOf(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []
}

/** Computes the policy form model. */
export function computePolicyFormView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const draft = (stores.ui.govDraftMeta ?? {}) as Readonly<Record<string, unknown>>
  const options = (stores.catalog.policyOptions ?? {}) as IPolicyOptions
  const allowed = new Set(textsOf(draft.allowedIntegrations))
  const required = new Set(textsOf(draft.requiredChecks))
  const groups = (options.groups ?? []).map((group) => ({
    id: group.id,
    title: groupTitle(group.id, locale),
    items: group.plugins.map((plugin) => checkItem(plugin, allowed, locale))
  }))
  const checks = (options.checks ?? []).map((check) => checkItem(check, required, locale))
  const knownPlugins = new Set(groups.flatMap((group) => group.items.map((item) => item.id)))
  const knownChecks = new Set(checks.map((check) => check.id))
  const hasOptions = groups.length > 0
  const unknown = hasOptions
    ? [
        ...[...allowed]
          .filter((id) => !knownPlugins.has(id))
          .map((id) => ({ id, field: 'allowedIntegrations' })),
        ...[...required]
          .filter((id) => !knownChecks.has(id))
          .map((id) => ({ id, field: 'requiredChecks' }))
      ]
    : []
  return {
    isPolicy: stores.ui.govDraftKind === 'policy',
    groups,
    checks,
    needsApproval: draft.requireShipApproval === true,
    pluginsNote: tConsole(
      locale,
      allowed.size === 0 ? 'policy.pluginsOpen' : 'policy.pluginsLimited'
    ),
    unknown,
    hasUnknown: unknown.length > 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computePolicyFormView'
})
