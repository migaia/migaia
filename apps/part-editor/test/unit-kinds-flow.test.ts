/**
 * Flows are units like the others in the Data tab: the unit creator offers the flow kind with its
 * template, and unit settings lists flows so their config can be changed.
 */
import { describe, expect, it } from 'vitest'
import { computeUnitConfigView } from '../metadata/derives/unit-config-view.ts'
import { UNIT_KINDS } from '../metadata/helpers/unit-kinds.ts'
import type { IState } from '../metadata/types.ts'

describe('flow units in the data tab', () => {
  it('can be created', () => {
    expect(UNIT_KINDS).toContain('flow')
  })

  it('can be edited in unit settings', () => {
    /** Settings view of a project with one flow. */
    const view = computeUnitConfigView({
      project: {
        projectId: 'shop',
        projects: [],
        storeMsg: '',
        state: {
          units: [
            { kind: 'flow', id: 'checkout', path: 'flows/checkout.ts', config: { kind: 'flow' } }
          ]
        } as unknown as IState
      },
      ui: {
        locale: 'en',
        unitConfigKind: 'flow',
        unitConfigId: 'checkout',
        unitConfigDraft: { kind: '', id: '', text: '' }
      }
    })
    expect(view.kindOptions.map((o: { value: string }) => o.value)).toContain('flow')
    expect(view.unitId).toBe('checkout')
  })
})
