/**
 * `defineFlow` units under `flows/`: the scanner finds them as kind `flow`; the contract check
 * reports each structural problem once as `FLOW_INVALID` on the flow file, and reports nothing for
 * a valid flow, even one whose Features are not provided (that is a state, not an error).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, HostErrorCode, scanProject } from '../src/index.ts'
import {
  cleanupFlowProjects,
  DERIVE_SOURCE,
  flowProject,
  flowSource,
  REFUND_FLOW
} from './helpers/flow-fixture.ts'

afterEach(cleanupFlowProjects)

/** Findings on `flows/refund.ts` of a project whose refund flow is `config`. */
async function flowFindings(config: string) {
  /** Project with the flow and the `needs-approval` derive. */
  const root = flowProject({
    'flows/refund.ts': flowSource(config),
    'derives/needs-approval.ts': DERIVE_SOURCE
  })
  return checkProject(await scanProject(root)).filter((f) => f.path === 'flows/refund.ts')
}

describe('flow check', () => {
  it('scans flows/ as flow units', async () => {
    /** Project with the refund flow. */
    const root = flowProject({
      'flows/refund.ts': flowSource(REFUND_FLOW),
      'derives/needs-approval.ts': DERIVE_SOURCE
    })
    /** Scanned flow unit. */
    const unit = (await scanProject(root)).units.get('flow:refund')
    expect(unit?.kind).toBe('flow')
    expect(unit?.config).toMatchObject({ kind: 'flow', start: 'submit' })
  })

  it('reports nothing for a valid flow whose Features are not provided', async () => {
    expect(await flowFindings(REFUND_FLOW)).toEqual([])
  })

  it.each([
    ['no steps', `{ start: 'a', steps: {} }`, 'steps'],
    ['unknown start', `{ start: 'missing', steps: { a: {} } }`, 'missing'],
    ['unknown target', `{ start: 'a', steps: { a: { next: [{ to: 'b' }] } } }`, 'b'],
    [
      'unknown derive',
      `{ start: 'a', steps: { a: { next: [{ to: 'a', when: 'no-such' }] } } }`,
      'no-such'
    ],
    ['non-string feature', `{ start: 'a', steps: { a: { features: [1] } } }`, 'features'],
    ['repeated feature', `{ start: 'a', steps: { a: { features: ['x', 'x'] } } }`, 'x'],
    ['non-object step', `{ start: 'a', steps: { a: 1 } }`, 'not an object'],
    ['bad step name', `{ start: 'Bad', steps: { Bad: {} } }`, 'Bad']
  ])('reports FLOW_INVALID once for %s', async (_name, config, detail) => {
    /** Findings of the flow. */
    const findings = await flowFindings(config)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ level: 'error', code: HostErrorCode.FLOW_INVALID })
    expect(findings[0]?.message).toContain(detail)
  })
})
