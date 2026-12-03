/**
 * Agents read the event-chain step catalog the editor palette uses: `partom graph steps` prints it
 * and MCP `catalog_steps` returns it, both from part-host's `STEP_CATALOG`, in declaration order.
 */
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { STEP_CATALOG } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import { executeMcpTool } from '../src/mcp.ts'

/** Repository root (this file lives in `packages/partom-cli/test`). */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** One listed step entry. */
type IListedStep = { type: string; title: { zh: string; en: string }; args: unknown[] }

/** Catalog types in declaration order. */
const TYPES = Object.keys(STEP_CATALOG)

describe('step catalog for agents', () => {
  it('prints the catalog with partom graph steps', () => {
    const run = spawnSync(
      'bun',
      [
        resolve(REPO_ROOT, 'packages/partom-cli/src/cli.ts'),
        'graph',
        'steps',
        '--project',
        resolve(REPO_ROOT, 'examples/orders-app')
      ],
      { encoding: 'utf8' }
    )
    expect(run.status, `${run.stdout}${run.stderr}`).toBe(0)
    const { steps } = JSON.parse(run.stdout) as { steps: IListedStep[] }
    expect(steps.map((s) => s.type)).toEqual(TYPES)
    expect(steps[0]).toMatchObject({
      type: TYPES[0],
      title: STEP_CATALOG[TYPES[0] as 'effect'].title
    })
  })

  it('returns the same catalog from MCP catalog_steps', async () => {
    const value = (await executeMcpTool(
      resolve(REPO_ROOT, 'examples/orders-app'),
      'catalog_steps',
      {}
    )) as {
      steps: IListedStep[]
    }
    expect(value.steps.map((s) => s.type)).toEqual(TYPES)
    for (const step of value.steps) expect(step.args).toBeInstanceOf(Array)
  })
})
