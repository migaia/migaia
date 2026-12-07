/**
 * The graph inspector shows a flow node's status and the capabilities it lacks: a disabled flow
 * lists each missing Feature with the step that needs it; an enabled flow says so and lists none.
 */
import { describe, expect, it } from 'vitest'
import { buildContractRows } from '../src/runtime-entry.ts'

/** Studio state without units. */
const STATE = { graph: { nodes: [], edges: [] }, pages: [], units: [], storeShapes: {} }

describe('flow inspector rows', () => {
  it('lists missing capabilities of a disabled flow', () => {
    /** Rows of a disabled flow. */
    const rows = buildContractRows(
      {
        kind: 'flow',
        id: 'refund',
        path: 'flows/refund.ts',
        flowEnabled: false,
        flowMissing: [
          { step: 'approve', feature: 'approval' },
          { step: 'execute', feature: 'notify' }
        ]
      },
      STATE,
      'zh'
    )
    expect(rows.find((r) => r.id === 'flowStatus')).toEqual({
      id: 'flowStatus',
      label: '状态',
      value: '未启用'
    })
    expect(rows.find((r) => r.id === 'flowMissing')).toEqual({
      id: 'flowMissing',
      label: '缺少的能力',
      value: 'approval（approve）、notify（execute）'
    })
  })

  it('says an enabled flow is enabled and lists nothing missing', () => {
    /** Rows of an enabled flow. */
    const rows = buildContractRows(
      { kind: 'flow', id: 'ship', path: 'flows/ship.ts', flowEnabled: true, flowMissing: [] },
      STATE,
      'en'
    )
    expect(rows.find((r) => r.id === 'flowStatus')).toEqual({
      id: 'flowStatus',
      label: 'Status',
      value: 'Enabled'
    })
    expect(rows.find((r) => r.id === 'flowMissing')).toBeUndefined()
  })
})
