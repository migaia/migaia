/* oxlint-disable unicorn/no-thenable -- `then` is the chain field of a subscription by contract. */
import { describe, expect, it } from 'vitest'
import type { ICondition, IChainStep, IEventSubscription, IPartNode } from '../src/index.ts'
import { rulesOf } from './fixtures/metadata.ts'

/** Box root with one click subscription. */
const sub = (subscription: Record<string, unknown>): IPartNode => ({
  tag: 'box@1',
  facets: { events: { click: { handler: 'eff@1', ...subscription } as IEventSubscription } }
})

describe('subscription chains', () => {
  it('accepts into, then and a single catch', () => {
    expect(
      rulesOf(
        sub({
          into: 'page.save',
          then: [{ handler: 'router.navigate@1' }],
          catch: {
            handler: 'part.set-state@1',
            args: { path: 'page.save.error', value: { $error: '' } }
          }
        })
      )
    ).toEqual([])
  })

  it('accepts an ordered catch list reading $error; rejects nested chains in it', () => {
    expect(
      rulesOf(
        sub({
          catch: [
            { handler: 'eff@1', args: { code: { $error: 'code' } } },
            { handler: 'router.navigate@1', when: { $eq: [{ $error: 'code' }, 'X'] } }
          ]
        })
      )
    ).toEqual([])
    expect(rulesOf(sub({ catch: [{ handler: 'eff@1', catch: { handler: 'eff@1' } }] }))).toEqual([
      'events.chain'
    ])
    expect(rulesOf(sub({ catch: [{ handler: 'eff@1', then: [] }] }))).toEqual(['events.chain'])
    expect(rulesOf(sub({ catch: [] }))).toEqual(['events.chain'])
    expect(rulesOf(sub({ catch: ['eff@1'] }))).toEqual(['events.chain'])
    expect(rulesOf(sub({ catch: [{ handler: 'a@1' }] }))).toEqual(['events.chain'])
  })

  it('reports derive steps, nested chains and bad into paths', () => {
    expect(rulesOf(sub({ then: [{ handler: 'a@1' }] }))).toEqual(['events.chain'])
    expect(rulesOf(sub({ then: [{ handler: 'eff@1', then: [] }] }))).toEqual(['events.chain'])
    expect(rulesOf(sub({ into: 'Bad Path' }))).toEqual(['events.chain'])
  })

  it('checks subscription-level when', () => {
    expect(rulesOf(sub({ when: { $state: 'host.forms.dirty' } }))).toEqual([])
    expect(rulesOf(sub({ when: { $event: 'needsPin' } }))).toEqual([])
    expect(rulesOf(sub({ when: { $origin: 'x' } }))).toEqual(['events.chain'])
  })

  it('checks references in then and catch steps', () => {
    for (const when of [
      { $origin: 'choice' },
      { $previous: 'choice' },
      { $and: [{ $event: 'material' }, { $route: 'params.project' }] },
      { $eq: [{ $previous: 'choice' }, 'discard'] }
    ])
      expect(rulesOf(sub({ then: [{ handler: 'eff@1', when }] }))).toEqual([])
    expect(
      rulesOf(
        sub({
          then: [
            { handler: 'eff@1', args: { target: { $event: 'target' }, id: { $origin: 'id' } } }
          ]
        })
      )
    ).toEqual([])
    expect(rulesOf(sub({ then: [{ handler: 'eff@1', when: { $error: 'code' } }] }))).toEqual([
      'events.chain'
    ])
    expect(
      rulesOf(
        sub({
          catch: {
            handler: 'part.set-state@1',
            when: { $eq: [{ $error: 'code' }, 'VERSION_CONFLICT'] },
            args: { value: { $error: '' } }
          }
        })
      )
    ).toEqual([])
    expect(
      rulesOf(
        sub({
          catch: { handler: 'part.set-state@1', when: { $in: [{ $error: 'code' }, ['A', 'B']] } }
        })
      )
    ).toEqual([])
    // A catch list is valid (previously rejected).
    expect(rulesOf(sub({ catch: [{ handler: 'part.set-state@1' }] }))).toEqual([])
  })

  it('rejects pre-3v when objects and $prop outside fragments', () => {
    for (const when of [
      { code: ['VERSION_CONFLICT'] },
      { field: 'confirmed', equals: true },
      { from: 'previous', field: 'confirmed' }
    ])
      expect(rulesOf(sub({ then: [{ handler: 'eff@1', when }] }))).toEqual(['events.chain'])
    expect(rulesOf(sub({ args: { s: { $prop: 'session' } } }))).toEqual(['events.chain'])
  })

  it('types step and subscription conditions as ICondition', () => {
    const when: IChainStep['when'] = { $not: { $state: 'page.x' } }
    const condition: ICondition | undefined = when
    const subscriptionWhen: IEventSubscription['when'] = condition
    expect(subscriptionWhen).toBeDefined()
  })
})
