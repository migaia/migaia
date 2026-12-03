/**
 * Step forms in the inspector: every event row carries the project's resources and message units
 * for the step argument controls, and a step text edit addresses the step inside the stored chain,
 * whether the chain is stored as `{ steps: [...] }` or as a bare step array.
 */
import { describe, expect, it } from 'vitest'
import { computeSelection } from '../metadata/derives/selection.ts'
import { i18nEditTarget } from '../metadata/effects/apply-i18n-text.ts'
import type { IPage, IState } from '../metadata/types.ts'

/** Page whose `go` button handles `press` with `chain`. */
function pageWith(chain: unknown): IPage {
  return {
    id: 'orders',
    root: {
      id: 'root',
      part: 'shadcn:stack',
      children: [{ id: 'go', part: 'shadcn:button', on: { press: chain } }]
    }
  } as unknown as IPage
}

describe('step text target', () => {
  it('keeps the steps key for an object chain', () => {
    const page = pageWith({ steps: [{ dialog: 'confirm' }] })
    expect(
      i18nEditTarget(page, 'go', {
        kind: 'step',
        name: 'title',
        event: 'press',
        path: ['steps', 0]
      })
    ).toEqual({ kind: 'step', name: 'title', event: 'press', path: ['steps', 0] })
  })

  it('drops the steps key for a chain stored as a bare array', () => {
    const page = pageWith([{ dialog: 'confirm' }])
    expect(
      i18nEditTarget(page, 'go', {
        kind: 'step',
        name: 'title',
        event: 'press',
        path: ['steps', 0, 'then', 1]
      })
    ).toEqual({ kind: 'step', name: 'title', event: 'press', path: [0, 'then', 1] })
  })

  it('leaves prop and aria targets as they are', () => {
    const page = pageWith({ steps: [] })
    expect(i18nEditTarget(page, 'go', { kind: 'prop', name: 'label' })).toEqual({
      kind: 'prop',
      name: 'label'
    })
  })
})

describe('event rows', () => {
  it('carry the resources and message units of the project', () => {
    /** Project with one unit of each kind a step form offers. */
    const state = {
      units: [
        { kind: 'effect', id: 'load', path: 'effects/load.ts', config: {} },
        { kind: 'store', id: 'filters', path: 'stores/filters.ts', config: {} },
        { kind: 'resource', id: 'api', path: 'resources/api.ts', config: {} },
        { kind: 'messages', id: 'orders', path: 'messages/orders.ts', config: {} },
        { kind: 'part', id: 'shadcn:button', path: 'x', config: { events: ['press'] } }
      ],
      storeShapes: {}
    } as unknown as IState
    const view = computeSelection({
      draft: { page: pageWith({ steps: [] }), selected: 'go' },
      project: { state },
      ui: { locale: 'en' }
    })
    const row = view.eventRows[0]
    expect(row?.resources?.map((u) => u.id)).toEqual(['api'])
    expect(row?.messageUnits?.map((u) => u.id)).toEqual(['orders'])
  })
})
