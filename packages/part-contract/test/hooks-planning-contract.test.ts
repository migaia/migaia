/* oxlint-disable unicorn/no-thenable -- `then` is the chain field of a subscription by contract. */
import { describe, expect, it } from 'vitest'
import {
  BuiltinKind,
  checkPlatformEffectArgs,
  createRuleEngine,
  groupRemoteDefinitions,
  HOOK_HANDLE_FORMAT,
  parseBlueprint,
  PART_STATE_ASSIGN,
  planHookCalls,
  planTransitions,
  PlatformEffect,
  ReactHook,
  RemoteExportKind,
  validateDescriptor,
  type ICatalogView,
  type IDescriptor,
  type IIssue,
  type IPartNode,
  type IStoreDescriptor,
  planDeriveMemo
} from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

/** Hook descriptors of the built-in React package, in the shape part-plugin-react registers. */
const reactDescriptors: readonly IDescriptor[] = Object.values(ReactHook).map(
  (id): IDescriptor => ({
    kind: 'hook',
    id,
    ...(id === ReactHook.effect || id === ReactHook.layoutEffect || id === ReactHook.insertionEffect
      ? { events: { run: { kind: 'custom' }, cleanup: { kind: 'custom' } } }
      : {}),
    ...(id === ReactHook.state ? { actions: { set: { type: 'object' } } } : {}),
    ...(id === ReactHook.optimistic ? { actions: { add: { type: 'object' } } } : {})
  })
)

/** Descriptors of the hook/transition/part-state rule tests. */
const descriptors: readonly IDescriptor[] = [
  { kind: 'part', id: 'card@1', events: { click: { kind: 'component' } } },
  ...reactDescriptors,
  { kind: 'reducer', id: 'shop.search@1', actions: { setQuery: { type: 'object' } } },
  { kind: 'effect', id: 'part.set-state@1' },
  { kind: 'effect', id: 'state.patch@1' },
  { kind: 'effect', id: 'part.dispatch@1' },
  { kind: 'effect', id: 'part.hook.call@1' },
  { kind: 'effect', id: 'log@1' }
]

/** Context namespace registered by the host (`source: context`). */
const stores: readonly IStoreDescriptor[] = [{ namespace: 'auth', source: 'context' }]

/** Catalog view with the host's state namespaces. */
const catalog: ICatalogView = { ...createTestCatalog(descriptors), stores: () => stores }

/** Engine over every built-in rule. */
const engine = createRuleEngine({ rules: builtinRules, catalog })

/** Hook, transition and part-state rule ids. */
const REV2_RULES = new Set([
  'hook.insertion-effect-writes',
  'hook.optimistic-outside-transition',
  'hook.state-write',
  'hook.deps-ref',
  'subscription.transition-hook',
  'subscription.transition-context-write',
  'state.reducer-unknown',
  'state.reducer-action'
])

/** `rule address path` of the issues of a root node (resolved phase). */
function rev2Issues(root: IPartNode): string[] {
  return engine
    .run('resolved', parseBlueprint({ id: 'bp', version: 1, root }))
    .filter((issue: IIssue) => REV2_RULES.has(issue.rule))
    .map((issue: IIssue) => `${issue.rule} ${issue.address} ${issue.path}`)
}

describe('hook, transition and part-state contract shapes', () => {
  it('declares the 14 react hook ids, the handle format and the reserved assign action', () => {
    expect(Object.values(ReactHook)).toEqual([
      'react.state@1',
      'react.memo@1',
      'react.callback@1',
      'react.actionState@1',
      'react.deferred@1',
      'react.effect@1',
      'react.layoutEffect@1',
      'react.insertionEffect@1',
      'react.id@1',
      'react.ref@1',
      'react.imperativeHandle@1',
      'react.optimistic@1',
      'react.transition@1',
      'react.formStatus@1'
    ])
    expect(HOOK_HANDLE_FORMAT).toBe('handle')
    expect(PART_STATE_ASSIGN).toBe('assign')
  })

  it('adds the reducer kind, the remote reducer export and its group', () => {
    expect(BuiltinKind.reducer).toBe('reducer')
    expect(RemoteExportKind.reducer).toBe('reducer')
    /** A reducer descriptor with its action table. */
    const reducer = validateDescriptor({
      kind: 'reducer',
      id: 'shop.search@1',
      actions: { setQuery: { type: 'object' } }
    })
    expect(groupRemoteDefinitions([{ descriptor: reducer }]).reducers).toHaveLength(1)
    expect(() =>
      validateDescriptor({ kind: 'reducer', id: 'shop.bad@1', actions: { x: 1 } })
    ).toThrow()
  })

  it('registers part.dispatch@1 with its argument schema', () => {
    expect(PlatformEffect.dispatch).toBe('part.dispatch@1')
    expect(checkPlatformEffectArgs('part.dispatch@1', { type: 'setQuery', payload: 1 })).toBe(
      undefined
    )
    expect(checkPlatformEffectArgs('part.dispatch@1', { node: 'r', type: 'x' })).toBe(undefined)
    expect(checkPlatformEffectArgs('part.dispatch@1', { payload: 1 })).not.toBe(undefined)
    expect(checkPlatformEffectArgs('part.dispatch@1', { type: 'x', extra: 1 })).not.toBe(undefined)
  })

  it('parses subscription transition and node state, rejecting malformed shapes', () => {
    /** Valid hook/transition/part-state blueprint. */
    const parsed = parseBlueprint({
      id: 'bp',
      version: 1,
      root: {
        tag: 'card@1',
        state: { reducer: 'shop.search@1', initial: { query: '', page: { $prop: 'page' } } },
        hooks: [{ as: 'pending', use: ReactHook.transition }],
        facets: { events: { click: { handler: 'log@1', transition: 'pending' } } }
      }
    })
    expect(parsed.root.state?.reducer).toBe('shop.search@1')
    expect(parsed.root.facets?.events?.click?.transition).toBe('pending')
    for (const root of [
      { tag: 'card@1', state: 'x' },
      { tag: 'card@1', state: { reducer: 1 } },
      { tag: 'card@1', state: { initial: [] } },
      { tag: 'card@1', facets: { events: { click: { handler: 'log@1', transition: 1 } } } },
      { tag: 'card@1', facets: { events: { click: { handler: 'log@1', transition: 'Bad' } } } }
    ])
      expect(() => parseBlueprint({ id: 'bp', version: 1, root })).toThrow(
        expect.objectContaining({ code: 'BLUEPRINT_INVALID' })
      )
  })
})

describe('built-in React hook, transition and part-state rules', () => {
  it('subscription.transition-hook: transition names a react.transition@1 here or above', () => {
    expect(
      rev2Issues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'pending', use: ReactHook.transition },
          { as: 'open', use: ReactHook.state }
        ],
        children: [
          {
            tag: 'card@1',
            id: 'child',
            facets: {
              events: {
                click: { handler: 'log@1', transition: 'pending' },
                'click.stop': { handler: 'log@1', transition: 'open' },
                'click.prevent': { handler: 'log@1', transition: 'missing' }
              }
            }
          }
        ]
      })
    ).toEqual([
      'subscription.transition-hook root/child click.stop',
      'subscription.transition-hook root/child click.prevent'
    ])
  })

  it('subscription.transition-context-write: a transition chain writing a context namespace warns', () => {
    /** Issues of the node. */
    const issues = engine
      .run(
        'resolved',
        parseBlueprint({
          id: 'bp',
          version: 1,
          root: {
            tag: 'card@1',
            id: 'root',
            hooks: [{ as: 'pending', use: ReactHook.transition }],
            facets: {
              events: {
                click: {
                  handler: 'part.set-state@1',
                  args: { path: 'part.query', value: 1 },
                  transition: 'pending',
                  then: [{ handler: 'part.set-state@1', args: { path: 'auth.user', value: 1 } }]
                },
                'click.stop': {
                  handler: 'part.set-state@1',
                  args: { path: 'page.x', value: 1 },
                  transition: 'pending'
                },
                'click.prevent': {
                  handler: 'part.set-state@1',
                  args: { path: 'auth.user', value: 1 }
                },
                // A patch of a context namespace in a transition chain warns the same way.
                'click.capture': {
                  handler: 'state.patch@1',
                  args: {
                    ops: [
                      { op: 'set', path: 'part.query', value: 1 },
                      { op: 'merge', path: 'auth.user', value: { a: 1 } }
                    ]
                  },
                  transition: 'pending'
                }
              }
            }
          }
        })
      )
      .filter((issue: IIssue) => issue.rule === 'subscription.transition-context-write')
    expect(issues.map((issue) => [issue.path, issue.severity])).toEqual([
      ['click/then/0/args/path', 'warning'],
      ['click.stop/args/path', 'warning'],
      ['click.capture/args/ops/1/path', 'warning']
    ])
  })

  it('hook.insertion-effect-writes: insertion effect chains may not write state', () => {
    expect(
      rev2Issues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'ins', use: ReactHook.insertionEffect },
          { as: 'eff', use: ReactHook.effect },
          { as: 'open', use: ReactHook.state }
        ],
        facets: {
          events: {
            'hook:ins.run': { handler: 'part.set-state@1', args: { path: 'part.x', value: 1 } },
            'hook:ins.cleanup': {
              handler: 'log@1',
              then: [{ handler: 'part.dispatch@1', args: { type: 'assign' } }]
            },
            'hook:eff.run': { handler: 'part.set-state@1', args: { path: 'part.x', value: 1 } }
          }
        }
      })
    ).toEqual([
      'hook.insertion-effect-writes root hook:ins.run',
      'hook.insertion-effect-writes root hook:ins.cleanup'
    ])
    expect(
      rev2Issues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'ins', use: ReactHook.insertionEffect },
          { as: 'open', use: ReactHook.state }
        ],
        facets: {
          events: {
            'hook:ins.run': {
              handler: 'part.hook.call@1',
              args: { as: 'open', action: 'set', args: { value: 1 } }
            },
            'hook:ins.cleanup': { handler: 'log@1', into: 'part.run' }
          }
        }
      })
    ).toEqual([
      'hook.insertion-effect-writes root hook:ins.run',
      'hook.insertion-effect-writes root hook:ins.cleanup'
    ])
  })

  it('hook.optimistic-outside-transition: add without transition warns', () => {
    expect(
      rev2Issues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'pending', use: ReactHook.transition },
          { as: 'likes', use: ReactHook.optimistic, args: { value: 1 } }
        ],
        facets: {
          events: {
            click: {
              handler: 'part.hook.call@1',
              args: { as: 'likes', action: 'add', args: { payload: 1 } }
            },
            'click.stop': {
              handler: 'part.hook.call@1',
              args: { as: 'likes', action: 'add', args: { payload: 1 } },
              transition: 'pending'
            }
          }
        }
      })
    ).toEqual(['hook.optimistic-outside-transition root click'])
  })

  it('hook.state-write: part.set-state@1 may not write a react.state@1 hook', () => {
    expect(
      rev2Issues({
        tag: 'card@1',
        id: 'root',
        hooks: [{ as: 'open', use: ReactHook.state }],
        facets: {
          events: {
            click: { handler: 'part.set-state@1', args: { path: 'open', value: true } },
            'click.stop': { handler: 'part.set-state@1', args: { path: 'hook.open', value: 1 } },
            'click.prevent': { handler: 'part.set-state@1', args: { path: 'part.open', value: 1 } },
            // Literal patch paths are checked the same way.
            'click.capture': {
              handler: 'state.patch@1',
              args: { ops: [{ op: 'set', path: 'open', value: true }] }
            }
          }
        }
      })
    ).toEqual([
      'hook.state-write root click/args/path',
      'hook.state-write root click.stop/args/path',
      'hook.state-write root click.capture/args/ops/0/path'
    ])
  })

  it('hook.deps-ref: deps items are value references', () => {
    expect(
      rev2Issues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'a', use: ReactHook.memo, args: { derive: 'x@1', deps: [{ $state: 'part.q' }] } },
          {
            as: 'b',
            use: ReactHook.memo,
            args: { derive: 'x@1', deps: [{ $state: 'part.q' }, 1] }
          },
          { as: 'c', use: ReactHook.callback, args: { deps: 'x' } },
          { as: 'd', use: ReactHook.effect, args: { deps: [] } },
          { as: 'e', use: ReactHook.imperativeHandle, args: { deps: ['x'] } },
          { as: 'f', use: ReactHook.layoutEffect }
        ]
      })
    ).toEqual([
      'hook.deps-ref root /hooks/1/args/deps/1',
      'hook.deps-ref root /hooks/2/args/deps',
      'hook.deps-ref root /hooks/4/args/deps/0'
    ])
  })

  it('state.reducer-unknown and state.reducer-action check reducers and literal action types', () => {
    expect(
      rev2Issues({
        tag: 'card@1',
        id: 'root',
        state: { reducer: 'shop.search@1' },
        facets: {
          events: {
            click: { handler: 'part.dispatch@1', args: { type: 'setQuery', payload: 'a' } },
            'click.stop': { handler: 'part.dispatch@1', args: { type: 'reset' } },
            'click.prevent': { handler: 'part.dispatch@1', args: { type: PART_STATE_ASSIGN } }
          }
        },
        children: [
          { tag: 'card@1', id: 'bad', state: { reducer: 'shop.gone@1' } },
          {
            tag: 'card@1',
            id: 'plain',
            facets: {
              events: {
                click: { handler: 'part.dispatch@1', args: { type: 'setQuery' } },
                'click.stop': {
                  handler: 'part.dispatch@1',
                  args: { node: 'root', type: 'setQuery' }
                },
                'click.prevent': { handler: 'part.dispatch@1', args: { type: { $event: 't' } } }
              }
            }
          }
        ]
      })
    ).toEqual([
      'state.reducer-unknown root/bad /state/reducer',
      'state.reducer-action root click.stop/args/type',
      'state.reducer-action root/plain click/args/type'
    ])
  })
})

describe('planHookCalls for react hooks and transitions', () => {
  /** Sample node combining transition, local state, deferred value and action dispatch. */
  const search: IPartNode = {
    tag: 'card@1',
    state: { reducer: 'shop.search@1', initial: { query: '', page: 1 } },
    hooks: [
      { as: 'pending', use: 'react.transition@1' },
      { as: 'open', use: 'react.state@1', args: { initial: false } },
      { as: 'shown', use: 'react.deferred@1', args: { value: { $state: 'part.query' } } }
    ],
    facets: {
      events: {
        click: {
          transition: 'pending',
          handler: 'part.dispatch@1',
          args: { type: 'setQuery', payload: { $event: 'value' } }
        },
        'hook:pending.done': { handler: 'log@1' }
      }
    }
  }

  it('plans the node hooks in order with their React eject forms', () => {
    /** Plan of the node. */
    const plan = planHookCalls(search, catalog)
    expect(plan.map((item) => item.variable)).toEqual(['pending', 'open', 'shown'])
    expect(plan.map((item) => item.react)).toEqual([
      {
        hook: 'useTransition',
        bind: ['pendingPending', 'startPending'],
        args: [],
        reads: { pending: 'pendingPending' }
      },
      { hook: 'useState', bind: ['open', 'setOpen'], args: ['initial'], reads: { '': 'open' } },
      {
        hook: 'useDeferredValue',
        bind: ['shown'],
        args: ['value', 'initial'],
        reads: { value: 'shown', stale: 'shownStale' }
      }
    ])
    expect(planTransitions(search)).toEqual([
      { event: 'click', transition: 'pending', start: 'startPending' }
    ])
    expect(JSON.stringify(planHookCalls(search, catalog))).toBe(JSON.stringify(plan))
  })

  it('turns run and cleanup subscriptions into the effect body and its cleanup', () => {
    /** Node with one effect hook and both subscriptions. */
    const node: IPartNode = {
      tag: 'card@1',
      hooks: [
        { as: 'sync', use: 'react.effect@1', args: { deps: [{ $state: 'page.v' }] } },
        { as: 'layout', use: 'react.layoutEffect@1' }
      ],
      facets: {
        events: {
          'hook:sync.run': { handler: 'log@1' },
          'hook:sync.cleanup': { handler: 'log@1' },
          'hook:layout.run': { handler: 'log@1' }
        }
      }
    }
    /** Plan of the node. */
    const plan = planHookCalls(node, catalog)
    expect(plan[0]?.react).toEqual({
      hook: 'useEffect',
      bind: [],
      args: ['deps'],
      reads: {},
      run: 'onSyncRun',
      cleanup: 'onSyncCleanup'
    })
    expect(plan[1]?.react).toEqual({
      hook: 'useLayoutEffect',
      bind: [],
      args: ['deps'],
      reads: {},
      run: 'onLayoutRun'
    })
  })

  it('covers every react hook id with an eject form and leaves other hooks without one', () => {
    /** Node using each react hook once, plus a non-react hook. */
    const node: IPartNode = {
      tag: 'card@1',
      hooks: [
        ...Object.values(ReactHook).map((use, index) => ({ as: `h${index}`, use })),
        { as: 'plain', use: 'log@1' }
      ]
    }
    /** React export per hook id. */
    const forms = Object.fromEntries(
      planHookCalls(node, catalog).map((item) => [item.hook.id, item.react?.hook])
    )
    expect(forms).toEqual({
      'react.state@1': 'useState',
      'react.memo@1': 'useMemo',
      'react.callback@1': 'useCallback',
      'react.actionState@1': 'useActionState',
      'react.deferred@1': 'useDeferredValue',
      'react.effect@1': 'useEffect',
      'react.layoutEffect@1': 'useLayoutEffect',
      'react.insertionEffect@1': 'useInsertionEffect',
      'react.id@1': 'useId',
      'react.ref@1': 'useRef',
      'react.imperativeHandle@1': 'useImperativeHandle',
      'react.optimistic@1': 'useOptimistic',
      'react.transition@1': 'useTransition',
      'react.formStatus@1': 'useFormStatus',
      'log@1': undefined
    })
  })
})

describe('plain $derive eject', () => {
  it('plans a $derive binding as useMemo over the references it reads, like react.memo@1', () => {
    /** Derive binding reading two state paths and a literal. */
    const binding = {
      $derive: 'shop.total@1',
      args: { items: { $state: 'part.items' }, rate: { $state: 'page.rate' }, fixed: 2 }
    }
    /** Eject plan of the binding. */
    const plan = planDeriveMemo(binding)
    /** The react.memo@1 plan of an equivalent hook item. */
    const memo = planHookCalls(
      {
        tag: 'card@1',
        hooks: [
          {
            as: 'total',
            use: ReactHook.memo,
            args: { derive: 'shop.total@1', deps: [{ $state: 'part.items' }] }
          }
        ]
      },
      catalog
    )[0]?.react
    expect(plan).toEqual({
      hook: 'useMemo',
      derive: 'shop.total@1',
      deps: ['/args/items', '/args/rate']
    })
    expect(plan.hook).toBe(memo?.hook)
    expect(JSON.stringify(planDeriveMemo(binding))).toBe(JSON.stringify(plan))
  })
})
