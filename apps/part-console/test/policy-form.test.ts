/**
 * A policy is filled in by choosing: its form lists the plugins a project may take and the release
 * checks the platform really runs, with what each is for, and a switch for the approval. Nobody
 * types names the platform would not know, and an old name it no longer knows can be seen and taken
 * out.
 */
import { describe, expect, it } from 'vitest'
import { computePolicyFormView } from '../metadata/derives/policy-form-view.ts'
import { runPolicyToggle } from '../metadata/effects/policy-toggle.ts'
import { buildGovStructuredModel } from '../metadata/helpers/gov-structured.ts'
import { readComposed } from './composed-metadata.ts'

/** One choice the service offers. */
function choice(id: string, zh: string) {
  return { id, title: { zh, en: id }, description: { zh: `${zh}的用途`, en: `What ${id} does` } }
}

/** Options of `policy.options`. */
const OPTIONS = {
  groups: [
    {
      id: 'state',
      single: true,
      plugins: [choice('store-zustand', '甲'), choice('store-jotai', '乙')]
    }
  ],
  checks: [choice('noWarnings', '没有警告'), choice('stagedFirst', '先发预发')]
}

/** Form view of policy `rules`. */
function viewOf(rules: Readonly<Record<string, unknown>>) {
  return computePolicyFormView({
    session: { locale: 'zh' },
    ui: { govDraftKind: 'policy', govDraftMeta: rules },
    catalog: { policyOptions: OPTIONS }
  })
}

/** UI state after switching `value` of `field` in a draft holding `rules`. */
async function toggled(
  rules: Readonly<Record<string, unknown>>,
  detail: { readonly field: string; readonly value?: string; readonly checked: boolean }
): Promise<Record<string, unknown>> {
  let state: Record<string, unknown> = {
    govDraftKind: 'policy',
    govDraftSpec: JSON.stringify(rules),
    govDraftMeta: rules,
    dialogSlugError: 'refused'
  }
  await runPolicyToggle({
    detail,
    stores: {
      ui: {
        get: () => state,
        setField: (key: string, value: unknown) => {
          state = { ...state, [key]: value }
        }
      }
    }
  })
  return state
}

describe('policy form', () => {
  it('lists plugins and checks by name and purpose, ticked as the draft says', () => {
    const view = viewOf({
      allowedIntegrations: ['store-jotai'],
      requiredChecks: ['stagedFirst'],
      requireShipApproval: true
    })
    expect(view.isPolicy).toBe(true)
    expect(view.groups[0]?.title).toMatch(/[一-龥]/)
    expect(view.groups[0]?.items).toEqual([
      { id: 'store-zustand', title: '甲', description: '甲的用途', checked: false },
      { id: 'store-jotai', title: '乙', description: '乙的用途', checked: true }
    ])
    expect(view.checks.map((check) => [check.id, check.checked])).toEqual([
      ['noWarnings', false],
      ['stagedFirst', true]
    ])
    expect(view.needsApproval).toBe(true)
    expect(view.unknown).toEqual([])
  })

  it('says whether plugins are limited at all', () => {
    const open = viewOf({ allowedIntegrations: [] }).pluginsNote
    const limited = viewOf({ allowedIntegrations: ['store-jotai'] }).pluginsNote
    expect(open).not.toBe(limited)
    expect(open).toMatch(/[一-龥]/)
  })

  it('shows names the platform does not know, so they can be taken out', async () => {
    const rules = { allowedIntegrations: ['slack'], requiredChecks: ['lint'] }
    expect(viewOf(rules).unknown).toEqual([
      { id: 'slack', field: 'allowedIntegrations' },
      { id: 'lint', field: 'requiredChecks' }
    ])
    const state = await toggled(rules, {
      field: 'allowedIntegrations',
      value: 'slack',
      checked: false
    })
    expect(state.govDraftMeta).toEqual({ allowedIntegrations: [], requiredChecks: ['lint'] })
  })

  it('writes each choice into the draft source and clears the refusal', async () => {
    const on = await toggled(
      { allowedIntegrations: ['store-jotai'] },
      { field: 'allowedIntegrations', value: 'store-zustand', checked: true }
    )
    expect(JSON.parse(String(on.govDraftSpec))).toEqual({
      allowedIntegrations: ['store-jotai', 'store-zustand']
    })
    expect(on.dialogSlugError).toBe('')
    const approval = await toggled({}, { field: 'requireShipApproval', checked: true })
    expect(approval.govDraftMeta).toEqual({ requireShipApproval: true })
  })

  it('takes the place of the field table', () => {
    const rules = { allowedIntegrations: [], requiredChecks: [], requireShipApproval: false }
    expect(buildGovStructuredModel(rules, 'policy').isContractKind).toBe(false)
    expect(
      readComposed(new URL('../metadata/fragments/gov-structured-theme-wrap.json', import.meta.url))
    ).toContain('gov-policy-form')
  })
})
