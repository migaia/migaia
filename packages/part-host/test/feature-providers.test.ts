/**
 * Plugins provide business Features by name (`features: { name: { modulePath, exportName } }`):
 * they land in `pluginRegistry.features`, two plugins providing one name are a `PLUGIN_CONFLICT`,
 * and an effect declaring a Feature no plugin provides gets a `FEATURE_NOT_PROVIDED` warning.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkProject,
  createPluginRegistry,
  HostErrorCode,
  registerPlugin,
  scanProject
} from '../src/index.ts'
import { cleanupFlowProjects, featurePlugin, flowProject } from './helpers/flow-fixture.ts'

afterEach(cleanupFlowProjects)

/** Effect declaring the Features `features` and using each one. */
function effectSource(features: readonly string[]): string {
  /** Uses of every Feature. */
  const uses = features.map((f) => `void ctx.features?.${f}`).join('\n  ')
  return `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'refund', reads: [], writes: [], resources: [], features: ${JSON.stringify(features)} })\nexport function refund(ctx: any) {\n  ${uses}\n}\n`
}

describe('Feature providers', () => {
  it('registers provided Features and records a conflict for a repeated name', () => {
    /** Registry under test. */
    const registry = createPluginRegistry()
    /** Provider of the approval Feature. */
    const approval = { modulePath: '/x/features.ts', exportName: 'approval' }
    registerPlugin(registry, { name: 'backend', features: { approval } })
    expect(registry.features.get('approval')).toEqual(approval)
    registerPlugin(registry, { name: 'other', features: { approval } })
    expect(registry.conflicts).toEqual([
      { kind: 'feature', id: 'approval', existingPlugin: 'backend', conflictingPlugin: 'other' }
    ])
  })

  it('loads Features from a local plugin directory', async () => {
    /** Project with a local plugin providing approval. */
    const root = flowProject(featurePlugin('backend', ['approval']), ['./plugins/backend'])
    /** Scanned project. */
    const project = await scanProject(root)
    expect(project.pluginRegistry.features.get('approval')?.exportName).toBe('approval')
  })

  it('warns when an effect declares a Feature no plugin provides', async () => {
    /** Project whose effect needs approval and refunds; only approval is provided. */
    const root = flowProject(
      {
        ...featurePlugin('backend', ['approval']),
        'effects/refund.ts': effectSource(['approval', 'refunds'])
      },
      ['./plugins/backend']
    )
    /** Findings about Feature providers. */
    const findings = checkProject(await scanProject(root)).filter(
      (f) => f.code === HostErrorCode.FEATURE_NOT_PROVIDED
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ level: 'warning', path: 'effects/refund.ts' })
    expect(findings[0]?.message).toContain('refunds')
  })
})
