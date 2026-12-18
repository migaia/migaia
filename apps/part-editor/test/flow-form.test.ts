/**
 * A flow unit names its steps, the step it starts at, the Features each step needs and where each
 * step goes next. The Data tab row form edits the steps: one row per step, its next steps as `to
 * when derive` text and its Features as comma-separated text. A flow has no type select.
 */
import { describe, expect, it } from 'vitest'
import { computeUnitFormView } from '../metadata/derives/unit-form-view.ts'
import { unitFormEdit } from '../metadata/effects/unit-form-edit.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IUiState } from '../metadata/stores/ui.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Flow config of the refund approval example. */
const CONFIG = {
  kind: 'flow',
  start: 'submit',
  steps: {
    submit: { next: [{ to: 'approve', when: 'refund-over-threshold' }, { to: 'execute' }] },
    approve: { features: ['approval'], next: [{ to: 'execute' }] },
    notify: { features: ['notify'] }
  }
}

/** Project with one flow. */
const STATE = {
  units: [{ kind: 'flow', id: 'refund', path: 'flows/refund.ts', config: CONFIG }],
  storeShapes: {}
} as unknown as IState

/** Form view of flow `refund`. */
function view() {
  return computeUnitFormView({
    project: { projectId: 'p', projects: [], state: STATE },
    ui: {
      locale: 'en',
      unitConfigKind: 'flow',
      unitConfigId: 'refund',
      unitConfigDraft: { kind: '', id: '', text: '' }
    }
  })
}

/** Runs the row form effect on flow `refund`; returns the config written. */
async function edit(op: Record<string, unknown>) {
  let ui: IUiState = { ...(uiInitial as IUiState), locale: 'en' }
  await unitFormEdit({
    detail: { kind: 'flow', id: 'refund', text: JSON.stringify(CONFIG), ...op },
    stores: {
      ui: {
        get: () => ui,
        update: (change: (s: IUiState) => IUiState) => {
          ui = change(ui)
        }
      }
    }
  } as never)
  return JSON.parse(ui.unitConfigDraft.text) as typeof CONFIG
}

describe('flow row form', () => {
  it('lists every step with its next steps and Features, without a type select', () => {
    const v = view()
    expect(v.hasForm).toBe(true)
    expect([v.hasChoice, v.hasText, v.hasExtra, v.hasFlag]).toEqual([false, true, true, false])
    expect([v.nameLabel, v.textLabel, v.extraLabel]).toEqual(['Step', 'Next steps', 'Features'])
    expect(v.rows.map((r) => [r.name, r.text, r.extra, r.extraDisabled])).toEqual([
      ['submit', 'approve when refund-over-threshold, execute', '', false],
      ['approve', 'execute', 'approval', false],
      ['notify', '', 'notify', false]
    ])
  })

  it('writes typed next steps as transitions, a condition after `when`', async () => {
    const config = await edit({
      op: 'set',
      key: 'notify',
      field: 'text',
      value: ' approve when needs-review ,  execute ,, '
    })
    expect(config.steps.notify).toEqual({
      features: ['notify'],
      next: [{ to: 'approve', when: 'needs-review' }, { to: 'execute' }]
    })
  })

  it('drops the next steps and Features of a step when their text is cleared', async () => {
    const afterNext = await edit({ op: 'set', key: 'approve', field: 'text', value: ' ' })
    expect(afterNext.steps.approve).toEqual({ features: ['approval'] })
    const afterFeatures = await edit({ op: 'set', key: 'approve', field: 'extra', value: '' })
    expect(afterFeatures.steps.approve).toEqual({ next: [{ to: 'execute' }] })
  })

  it('adds a step named after the steps already there', async () => {
    const config = await edit({ op: 'add' })
    expect(Object.keys(config.steps)).toEqual(['submit', 'approve', 'notify', 'step4'])
    expect((config.steps as Record<string, unknown>).step4).toEqual({})
  })

  it('hides the type select on the page when the form has none', () => {
    /** Editor page text. */
    const page = readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
    /** Choice select node. */
    const node = JSON.stringify(findNode(JSON.parse(page), 'unit-form-row-choice'))
    expect(node).toContain('"select":"hasChoice"')
  })
})

/** Node with `id` below `node`. */
function findNode(node: unknown, id: string): unknown {
  if (node === null || typeof node !== 'object') return undefined
  if ((node as { id?: string }).id === id) return node
  for (const value of Object.values(node)) {
    /** Match inside this value. */
    const hit = Array.isArray(value)
      ? value.map((v) => findNode(v, id)).find((v) => v !== undefined)
      : findNode(value, id)
    if (hit !== undefined) return hit
  }
  return undefined
}
