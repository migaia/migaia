/**
 * `flowStatus` lists the Features a flow's steps need that no plugin provides, in step then Feature
 * declaration order (each step and Feature pair once); a flow with none missing is enabled. The
 * graph has a `flow:<id>` node carrying the status and a `reads` edge from the flow to each
 * transition's derive.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, flowStatus, scanProject } from '../src/index.ts'
import {
  cleanupFlowProjects,
  DERIVE_SOURCE,
  featurePlugin,
  flowProject,
  flowSource,
  REFUND_FLOW
} from './helpers/flow-fixture.ts'

afterEach(cleanupFlowProjects)

/** Scanned project with the refund flow and a plugin providing `provided`. */
async function refundProject(provided: readonly string[]) {
  /** Project root. */
  const root = flowProject(
    {
      ...featurePlugin('backend', provided),
      'flows/refund.ts': flowSource(REFUND_FLOW),
      'derives/needs-approval.ts': DERIVE_SOURCE
    },
    ['./plugins/backend']
  )
  return scanProject(root)
}

describe('flow status', () => {
  it('lists missing Features in step order and enables a fully provided flow', async () => {
    /** Project providing only refunds. */
    const partial = await refundProject(['refunds'])
    /** Flow unit. */
    const unit = partial.units.get('flow:refund')
    if (unit === undefined) throw new Error('flow not scanned')
    expect(flowStatus(partial, unit)).toEqual({
      enabled: false,
      missing: [
        { step: 'approve', feature: 'approval' },
        { step: 'execute', feature: 'notify' }
      ]
    })
    /** Project providing everything. */
    const full = await refundProject(['refunds', 'approval', 'notify'])
    expect(flowStatus(full, full.units.get('flow:refund') ?? unit)).toEqual({
      enabled: true,
      missing: []
    })
  })

  it('puts the status on the flow graph node and links transition derives', async () => {
    /** Project providing only refunds. */
    const project = await refundProject(['refunds'])
    /** Graph of the project. */
    const graph = buildGraph(project)
    /** Flow node. */
    const node = graph.nodes.find((n) => n.key === 'flow:refund')
    expect(node).toMatchObject({
      kind: 'flow',
      path: 'flows/refund.ts',
      flowEnabled: false,
      flowMissing: [
        { step: 'approve', feature: 'approval' },
        { step: 'execute', feature: 'notify' }
      ]
    })
    expect(graph.edges).toContainEqual({
      from: 'flow:refund',
      to: 'derive:needs-approval',
      type: 'reads',
      label: 'submit→approve'
    })
  })
})
