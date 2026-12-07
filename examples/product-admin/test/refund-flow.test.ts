/**
 * The refund approval flow of the product admin example (submit, approve when the amount is over
 * the threshold, execute, notify) is enabled because the project's demo backend plugin provides the
 * `approval` and `notify` Features; without that plugin the flow is disabled and names both missing
 * capabilities with their steps.
 */
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { flowStatus, scanProject } from '@migaia/part-host'

/** Product admin example root. */
const PRODUCT_ADMIN_DIR = resolve(import.meta.dirname, '..')

describe('product admin refund flow', () => {
  it('is enabled by the demo backend plugin and disabled without it', async () => {
    /** Scanned example project. */
    const project = await scanProject(PRODUCT_ADMIN_DIR)
    /** Refund flow unit. */
    const unit = project.units.get('flow:refund-approval')
    if (unit === undefined) throw new Error('refund flow not scanned')
    expect(flowStatus(project, unit)).toEqual({ enabled: true, missing: [] })
    /** Same project without any provided Feature. */
    const bare = { ...project, pluginRegistry: { ...project.pluginRegistry, features: new Map() } }
    expect(flowStatus(bare, unit)).toEqual({
      enabled: false,
      missing: [
        { step: 'approve', feature: 'approval' },
        { step: 'notify', feature: 'notify' }
      ]
    })
  })
})
