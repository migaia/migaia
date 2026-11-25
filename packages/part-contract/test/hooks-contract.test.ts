/* oxlint-disable unicorn/no-thenable -- `then` is the chain field of a subscription by contract. */
import { describe, expect, it } from 'vitest'
import {
  BuiltinKind,
  createRuleEngine,
  groupRemoteDefinitions,
  HOOK_ELEMENT_FORMAT,
  HOOK_ELEMENT_SCHEMA,
  HOOK_ELEMENTS_SCHEMA,
  HOOK_TARGET_LIST_MESSAGE,
  HOOK_EVENT_PREFIX,
  HookElementGlobal,
  hookEventName,
  HookType,
  parseBlueprint,
  parseHookEvent,
  planHookCalls,
  PlatformDerive,
  PlatformEffect,
  REFERENCE_SOURCES,
  referenceSource,
  RemoteExportKind,
  SUBSCRIPTION_QUEUE_LIMIT,
  SubscriptionConcurrency,
  validateDescriptor,
  valueRefKey,
  type IDescriptor,
  type IIssue,
  type IPartNode
} from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { locatedReferences } from '../src/platform/references.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

/** Hook, part and effect descriptors of the hook rule tests. */
const descriptors: readonly IDescriptor[] = [
  { kind: 'part', id: 'card@1', events: { click: { kind: 'component' } } },
  { kind: 'part', id: 'button@1', events: { click: { kind: 'component' } } },
  {
    kind: 'hook',
    id: 'ahooks.size@1',
    type: 'environment',
    args: {
      type: 'object',
      properties: { target: { type: 'string', format: 'element' } }
    },
    result: { type: 'object' }
  },
  {
    kind: 'hook',
    id: 'ahooks.clickAway@1',
    type: 'events',
    args: { type: 'object', properties: { target: HOOK_ELEMENTS_SCHEMA } }
  },
  {
    kind: 'hook',
    id: 'ahooks.debounce@1',
    type: 'compute',
    args: { type: 'object', properties: { value: {}, wait: { type: 'number' } } }
  },
  {
    kind: 'hook',
    id: 'ahooks.interval@1',
    type: 'events',
    events: { tick: { kind: 'custom' } },
    actions: { clear: {} }
  },
  {
    kind: 'hook',
    id: 'ahooks.boolean@1',
    type: 'status',
    actions: { toggle: {}, setTrue: {}, setFalse: {}, set: { type: 'object' } }
  },
  { kind: 'hook', id: 'test.mount@1', type: 'lifecycle', events: { mount: { kind: 'custom' } } },
  { kind: 'hook', id: 'test.plain@1' },
  { kind: 'effect', id: 'cmd.refresh@1' },
  { kind: 'effect', id: 'part.hook.call@1' },
  { kind: 'effect', id: 'part.confirm@1' },
  {
    kind: 'effect',
    id: 'cmd.write@1',
    meta: {
      'part.command': {
        name: 'org.write',
        kind: 'write',
        transport: 'part.commands',
        idempotency: 'key',
        scope: [],
        tags: []
      }
    }
  },
  { kind: 'effect', id: 'api.save@1', meta: { 'part.http': { api: 'api', operation: 'save' } } },
  { kind: 'derive', id: 'lt@1' }
]

/** Catalog view of the hook tests. */
const catalog = createTestCatalog(descriptors)

/** Engine over every built-in rule and the hook catalog. */
const engine = createRuleEngine({ rules: builtinRules, catalog })

/** `rule path` lines of the hook-related issues of a root node (resolved phase). */
function hookIssues(root: IPartNode): string[] {
  return engine
    .run('resolved', parseBlueprint({ id: 'bp', version: 1, root }))
    .filter(
      (issue: IIssue) =>
        issue.rule.startsWith('hook.') || issue.rule === 'subscription.concurrency-missing'
    )
    .map((issue: IIssue) => `${issue.rule} ${issue.address} ${issue.path}`)
}

/** Sample node with hook declarations. */
const cardNode: IPartNode = {
  tag: 'card@1',
  id: 'root',
  hooks: [
    { as: 'size', use: 'ahooks.size@1' },
    {
      as: 'q',
      use: 'ahooks.debounce@1',
      args: { value: { $state: 'part.keyword' }, wait: 300 }
    },
    { as: 'timer', use: 'ahooks.interval@1', args: { delay: 1000 } },
    { as: 'open', use: 'ahooks.boolean@1', args: { initial: false } }
  ],
  facets: {
    props: {
      compact: {
        $derive: 'lt@1',
        args: { a: { $hook: 'size', path: 'width' }, b: 480 }
      }
    },
    events: {
      'hook:timer.tick': { handler: 'cmd.refresh@1' },
      click: { handler: 'part.hook.call@1', args: { as: 'open', action: 'toggle' } }
    }
  }
}

describe('hook contract constants', () => {
  it('fixes the hook types, concurrency modes, prefix and queue limit', () => {
    expect(Object.keys(HookType)).toEqual([
      'lifecycle',
      'events',
      'environment',
      'status',
      'compute',
      'effect',
      'resource',
      'custom'
    ])
    expect(Object.keys(SubscriptionConcurrency)).toEqual([
      'parallel',
      'exhaust',
      'restart',
      'queue'
    ])
    expect(HOOK_EVENT_PREFIX).toBe('hook:')
    expect(SUBSCRIPTION_QUEUE_LIMIT).toBe(100)
    expect(PlatformEffect.hookCall).toBe('part.hook.call@1')
    expect(PlatformDerive.subscriptionPending).toBe('part.subscription.pending@1')
    expect(BuiltinKind.hook).toBe('hook')
    expect(RemoteExportKind.hook).toBe('hook')
  })

  it('formats and parses hook event names', () => {
    expect(hookEventName('timer', 'tick')).toBe('hook:timer.tick')
    expect(parseHookEvent('hook:timer.tick')).toEqual({ as: 'timer', event: 'tick' })
    expect(parseHookEvent('click')).toBeUndefined()
    expect(parseHookEvent('hook:timer')).toBeUndefined()
  })
})

describe('hook descriptor kind', () => {
  it('accepts a hook descriptor with every field', () => {
    expect(
      validateDescriptor({
        kind: 'hook',
        id: 'x.hook@1',
        type: 'status',
        async: true,
        args: { type: 'object' },
        result: { type: 'object' },
        events: { change: { kind: 'custom' } },
        actions: { toggle: {} },
        deps: ['http']
      }).kind
    ).toBe('hook')
  })

  it('rejects an unknown type, a non-boolean async and malformed actions', () => {
    for (const bad of [
      { type: 'other' },
      { async: 'yes' },
      { actions: ['toggle'] },
      { actions: { toggle: 1 } },
      { events: { tick: { kind: 'dom' } } }
    ])
      expect(() => validateDescriptor({ kind: 'hook', id: 'x.hook@1', ...bad })).toThrow(
        expect.objectContaining({ code: 'DESCRIPTOR_INVALID' })
      )
  })
})

describe('hooks layer shape and $hook reference', () => {
  it('reads $hook with an optional path as a signals reference', () => {
    expect(valueRefKey({ $hook: 'size' })).toBe('$hook')
    expect(valueRefKey({ $hook: 'size', path: 'width' })).toBe('$hook')
    expect(valueRefKey({ $hook: 'size', other: 1 })).toBeUndefined()
    expect(REFERENCE_SOURCES.$hook).toBe('signals')
    expect(referenceSource({ $hook: 'size' })).toBe('signals')
  })

  it('rejects a hooks layer that is not a list of { as, use } records', () => {
    for (const hooks of [{}, [1], [{ as: 'a' }], [{ use: 'x@1' }]])
      expect(() =>
        parseBlueprint({ id: 'bp', version: 1, root: { tag: 'card@1', hooks } })
      ).toThrow(expect.objectContaining({ code: 'BLUEPRINT_INVALID' }))
  })

  it('rejects an unknown concurrency mode', () => {
    expect(() =>
      parseBlueprint({
        id: 'bp',
        version: 1,
        root: {
          tag: 'card@1',
          facets: { events: { click: { handler: 'cmd.refresh@1', concurrency: 'drop' } } }
        }
      })
    ).toThrow(expect.objectContaining({ code: 'BLUEPRINT_INVALID' }))
  })

  it('accepts the hooked card node without issues', () => {
    expect(hookIssues(cardNode)).toEqual([])
    // Hook references pass the built-in binding rules too.
    expect(
      engine
        .run('resolved', parseBlueprint({ id: 'bp', version: 1, root: cardNode }))
        .filter((issue) => issue.severity === 'error')
        .map((issue) => issue.rule)
    ).toEqual([])
  })
})

describe('hook rules', () => {
  it('hook.layer-when: a hooks item may not carry when', () => {
    expect(
      hookIssues({
        tag: 'card@1',
        id: 'root',
        hooks: [{ as: 'size', use: 'ahooks.size@1', when: { $state: 'page.on' } } as never]
      })
    ).toEqual(['hook.layer-when root /hooks/0/when'])
  })

  it('hook.name-unique: duplicate or malformed names', () => {
    expect(
      hookIssues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'size', use: 'ahooks.size@1' },
          { as: 'size', use: 'ahooks.size@1' },
          { as: 'Bad-name', use: 'ahooks.size@1' }
        ]
      })
    ).toEqual(['hook.name-unique root /hooks/1/as', 'hook.name-unique root /hooks/2/as'])
  })

  it('hook.ref-order: an item may read only earlier hooks; earlier ones pass', () => {
    expect(
      hookIssues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'q', use: 'ahooks.debounce@1', args: { value: { $hook: 'size' } } },
          { as: 'size', use: 'ahooks.size@1' },
          { as: 'self', use: 'ahooks.debounce@1', args: { value: { $hook: 'self' } } },
          { as: 'ok', use: 'ahooks.debounce@1', args: { value: { $hook: 'size', path: 'width' } } }
        ]
      })
    ).toEqual([
      'hook.ref-order root /hooks/0/args/value',
      'hook.ref-order root /hooks/2/args/value'
    ])
  })

  it('hook.ref-scope: descendants read ancestors, missing names fail', () => {
    /** Root with a size hook and a child reading it plus a missing one. */
    const root: IPartNode = {
      tag: 'card@1',
      id: 'root',
      hooks: [{ as: 'size', use: 'ahooks.size@1' }],
      children: [
        {
          tag: 'card@1',
          id: 'child',
          when: { $hook: 'size', path: 'width' },
          facets: {
            props: { a: { $hook: 'size' }, b: { $hook: 'nope' } },
            events: { click: { handler: 'cmd.refresh@1', args: { x: { $hook: 'gone' } } } }
          }
        }
      ]
    }
    expect(hookIssues(root)).toEqual([
      'hook.ref-scope root/child /facets/props/b',
      'hook.ref-scope root/child /facets/events/click/args/x'
    ])
  })

  it('hook.event-unknown: unknown hook name or event', () => {
    expect(
      hookIssues({
        tag: 'card@1',
        id: 'root',
        hooks: [{ as: 'timer', use: 'ahooks.interval@1' }],
        facets: {
          events: {
            'hook:timer.tick': { handler: 'cmd.refresh@1' },
            'hook:timer.tock': { handler: 'cmd.refresh@1' },
            'hook:other.tick': { handler: 'cmd.refresh@1' }
          }
        }
      })
    ).toEqual([
      'hook.event-unknown root hook:timer.tock',
      'hook.event-unknown root hook:other.tick'
    ])
  })

  it('hook.target-node: element targets must name a node of the blueprint', () => {
    expect(
      hookIssues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'a', use: 'ahooks.size@1' },
          { as: 'b', use: 'ahooks.size@1', args: { target: 'root/inner' } },
          { as: 'c', use: 'ahooks.size@1', args: { target: 'root/missing' } }
        ],
        children: [{ tag: 'card@1', id: 'inner' }]
      })
    ).toEqual(['hook.target-node root /hooks/2/args/target'])
  })

  it('hook.target-node: an address list checks every entry; document and window need no node', () => {
    expect(HOOK_ELEMENT_SCHEMA).toEqual({ type: 'string', format: HOOK_ELEMENT_FORMAT })
    expect(HOOK_ELEMENTS_SCHEMA).toEqual({
      type: ['string', 'array'],
      items: { type: 'string' },
      format: HOOK_ELEMENT_FORMAT
    })
    expect(HookElementGlobal).toEqual({ document: '$document', window: '$window' })
    expect(
      hookIssues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'a', use: 'ahooks.clickAway@1', args: { target: ['root/inner', 'root'] } },
          { as: 'b', use: 'ahooks.clickAway@1', args: { target: ['root/inner', 'root/missing'] } },
          { as: 'c', use: 'ahooks.size@1', args: { target: HookElementGlobal.document } },
          {
            as: 'd',
            use: 'ahooks.clickAway@1',
            args: { target: [HookElementGlobal.window, 'root'] }
          }
        ],
        children: [{ tag: 'card@1', id: 'inner' }]
      })
    ).toEqual(['hook.target-node root /hooks/1/args/target/1'])
  })

  it('hook.target-node: a list on a single-target field is its own issue', () => {
    /** Issues of a single-target field given a list. */
    const issues = engine
      .run(
        'resolved',
        parseBlueprint({
          id: 'bp',
          version: 1,
          root: {
            tag: 'card@1',
            id: 'root',
            hooks: [{ as: 'a', use: 'ahooks.size@1', args: { target: ['root'] } }]
          }
        })
      )
      .filter((issue: IIssue) => issue.rule === 'hook.target-node')
    expect(issues.map((issue) => [issue.path, issue.messageKey])).toEqual([
      ['/hooks/0/args/target', HOOK_TARGET_LIST_MESSAGE]
    ])
  })

  it('hook.unknown: use must name a hook in the catalog', () => {
    expect(
      hookIssues({
        tag: 'card@1',
        id: 'root',
        hooks: [
          { as: 'a', use: 'missing.hook@1' },
          { as: 'b', use: 'cmd.refresh@1' }
        ]
      })
    ).toEqual(['hook.unknown root /hooks/0/use', 'hook.unknown root /hooks/1/use'])
  })

  it('subscription.concurrency-missing warns on submit-like chains only', () => {
    /** Root subscribing three events: write command, http write in then, confirm with mode. */
    const root: IPartNode = {
      tag: 'button@1',
      id: 'root',
      facets: {
        events: {
          click: { handler: 'cmd.write@1' },
          'click.once': {
            handler: 'cmd.refresh@1',
            then: [{ handler: 'api.save@1' }]
          },
          focus: { handler: 'part.confirm@1' },
          blur: { handler: 'part.confirm@1', concurrency: 'exhaust' },
          keydown: { handler: 'cmd.refresh@1' }
        }
      }
    }
    expect(hookIssues(root)).toEqual([
      'subscription.concurrency-missing root click',
      'subscription.concurrency-missing root click.once',
      'subscription.concurrency-missing root focus'
    ])
    expect(
      builtinRules.find((rule) => rule.id === 'subscription.concurrency-missing')?.severity
    ).toBe('warning')
  })
})

describe('planHookCalls', () => {
  it('plans the hooked card node: variables, order, event callbacks and actions', () => {
    /** Plan of the card node. */
    const plan = planHookCalls(cardNode, catalog)
    expect(plan.map((item) => item.variable)).toEqual(['size', 'q', 'timer', 'open'])
    expect(plan[0]?.hook).toEqual({ id: 'ahooks.size@1', type: 'environment', async: false })
    expect(plan[1]?.args).toEqual({ value: { $state: 'part.keyword' }, wait: 300 })
    expect(plan[2]?.events).toEqual({ tick: 'onTimerTick' })
    expect(plan[3]?.actions).toEqual(['toggle'])
    expect(plan[0]?.events).toEqual({})
    expect(plan[0]?.actions).toEqual([])
    expect(JSON.stringify(planHookCalls(cardNode, catalog))).toBe(JSON.stringify(plan))
  })

  it('moves lifecycle hooks first unless a $hook dependency holds them back', () => {
    /** Node mixing lifecycle and other hooks. */
    const node: IPartNode = {
      tag: 'card@1',
      hooks: [
        { as: 'size', use: 'ahooks.size@1' },
        { as: 'mount', use: 'test.mount@1' },
        { as: 'late', use: 'test.mount@1', args: { width: { $hook: 'size', path: 'width' } } },
        { as: 'plain', use: 'test.plain@1' }
      ]
    }
    /** Plan of the node. */
    const plan = planHookCalls(node, catalog)
    expect(plan.map((item) => item.variable)).toEqual(['mount', 'size', 'late', 'plain'])
    expect(plan[3]?.hook.type).toBe('custom')
  })

  it('generates hook call lines with a minimal generator', () => {
    /** Export names of the hooks, as a generator would read them from the hook definitions. */
    const exportName: Record<string, string> = {
      'ahooks.size@1': 'useSize',
      'ahooks.debounce@1': 'useDebounce',
      'ahooks.interval@1': 'useInterval',
      'ahooks.boolean@1': 'useBoolean'
    }
    /** Generated lines. */
    const lines = planHookCalls(cardNode, catalog).map(
      (item) =>
        `const ${item.variable} = ${exportName[item.hook.id]}(${Object.keys(item.args ?? {}).join(', ')})`
    )
    expect(lines).toEqual([
      'const size = useSize()',
      'const q = useDebounce(value, wait)',
      'const timer = useInterval(delay)',
      'const open = useBoolean(initial)'
    ])
  })
})

describe('hook sources and references', () => {
  it('groups remote hook exports under hooks', () => {
    /** Groups of a hook and a derive definition. */
    const groups = groupRemoteDefinitions([
      { descriptor: { kind: 'hook', id: 'w.clock@1' } },
      { descriptor: { kind: 'derive', id: 'd@1' } }
    ])
    expect(groups.hooks.map((item) => item.descriptor.id)).toEqual(['w.clock@1'])
    expect(groups.unsupported).toEqual([])
  })

  it('reports hook uses and their argument references as definition references', () => {
    /** References of the card blueprint. */
    const found = locatedReferences(
      [parseBlueprint({ id: 'bp', version: 1, root: cardNode })],
      catalog
    )
    expect(
      found.filter((item) => item.kind === 'hook').map((item) => `${item.id} ${item.path}`)
    ).toEqual([
      'ahooks.size@1 /hooks/0/use',
      'ahooks.debounce@1 /hooks/1/use',
      'ahooks.interval@1 /hooks/2/use',
      'ahooks.boolean@1 /hooks/3/use'
    ])
    expect(found.some((item) => item.kind === 'state' && item.path === '/hooks/1/args/value')).toBe(
      true
    )
  })
})
