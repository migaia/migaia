import { describe, expect, it } from 'vitest'
import { createRuleEngine, descriptorView, parseBlueprint, type IDescriptor } from '../src/index.ts'
import {
  builtinRules,
  canAddModifier,
  DOM_EVENTS,
  isBindableDerive,
  isEffectHandler,
  isSubscribableEvent,
  modifierAppliesTo,
  slotAccepts,
  slotAllowsMember,
  slotHasRoom
} from '../src/doctor/index.ts'

/** Catalog used by the predicate truth tables. */
const descriptors: IDescriptor[] = [
  {
    kind: 'part',
    id: 'box@1',
    events: {
      'orders:open': { kind: 'custom' },
      pick: { kind: 'component' },
      stop: { kind: 'component', cancelable: true }
    }
  },
  { kind: 'part', id: 'btn@1', behavior: { semantics: { role: 'button' } } },
  { kind: 'modifier', id: 'stop@1', eventKinds: ['dom'], placement: false },
  { kind: 'modifier', id: 'outside@1', eventKinds: ['dom'], placement: true },
  { kind: 'modifier', id: 'any@1', placement: false } as IDescriptor,
  {
    kind: 'modifier',
    id: 'prevent@1',
    eventKinds: ['dom', 'custom', 'component'],
    placement: false
  },
  { kind: 'event-source', id: 'visible@1', event: 'visible' } as IDescriptor,
  { kind: 'effect', id: 'eff@1' }
]
/** Catalog view of the descriptors. */
const catalog = descriptorView(descriptors)
/** Looks a descriptor up by id. */
const get = (id: string) => catalog.get(id) as IDescriptor

describe('rule predicates', () => {
  it('slot predicates', () => {
    expect(slotAccepts(undefined, 'btn@1')).toBe(true)
    expect(slotAccepts({ accepts: ['btn'] }, 'btn@1')).toBe(true)
    expect(slotAccepts({ accepts: ['chip'] }, 'btn@1')).toBe(false)
    expect(slotHasRoom({ max: 2 }, 1)).toBe(true)
    expect(slotHasRoom({ max: 2 }, 2)).toBe(false)
    expect(slotAllowsMember({ interactive: false }, get('btn@1'))).toBe(false)
    expect(slotAllowsMember({ interactive: false }, get('box@1'))).toBe(true)
  })

  it('modifier predicates, including component events', () => {
    expect(modifierAppliesTo(get('stop@1'), 'component')).toBe(false)
    expect(modifierAppliesTo(get('stop@1'), 'custom')).toBe(false)
    expect(modifierAppliesTo(get('stop@1'), 'dom')).toBe(true)
    expect(modifierAppliesTo(get('prevent@1'), 'component')).toBe(true)
    expect(modifierAppliesTo(get('any@1'), 'dom')).toBe(true)
    expect(modifierAppliesTo(get('any@1'), 'component')).toBe(true)
    expect(canAddModifier(catalog, ['stop@1'], get('stop@1'), false)).toBe(false)
    expect(
      canAddModifier(catalog, ['outside@1'], { ...get('outside@1'), id: 'edge@1' }, false)
    ).toBe(false)
    expect(canAddModifier(catalog, [], get('outside@1'), true)).toBe(false)
    expect(canAddModifier(catalog, [], get('outside@1'), false)).toBe(true)
  })

  it('reports prevent@1 on non-cancelable component events only', () => {
    const engine = createRuleEngine({ rules: builtinRules, catalog })
    const run = (key: string) =>
      engine
        .run(
          'resolved',
          parseBlueprint({
            id: 'b',
            version: 1,
            root: {
              tag: 'box@1',
              facets: { events: { [key]: { handler: 'eff@1', modifiers: ['prevent@1'] } } }
            }
          })
        )
        .map((issue) => issue.rule)
    expect(run('pick')).toEqual(['event.prevent-cancelable'])
    expect(run('stop')).toEqual([])
  })

  it('derive, effect and event predicates', () => {
    expect(isBindableDerive({ kind: 'derive', id: 'd@1', writes: ['page.x'] })).toBe(false)
    expect(isBindableDerive({ kind: 'derive', id: 'd@1', writes: [] })).toBe(true)
    expect(isBindableDerive(undefined)).toBe(true)
    expect(isEffectHandler({ kind: 'effect', id: 'e@1' })).toBe(true)
    expect(isEffectHandler({ kind: 'derive', id: 'e@1' })).toBe(false)
    expect(isEffectHandler(undefined)).toBe(true)
    expect(isSubscribableEvent(catalog, get('box@1'), 'orders:open')).toBe(true)
    expect(isSubscribableEvent(catalog, get('box@1'), 'click')).toBe(true)
    expect(isSubscribableEvent(catalog, get('box@1'), 'visible')).toBe(true)
    expect(isSubscribableEvent(catalog, get('box@1'), 'nothing')).toBe(false)
    expect(DOM_EVENTS.has('click')).toBe(true)
  })
})
