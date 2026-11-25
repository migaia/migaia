/* oxlint-disable unicorn/no-thenable -- `then` is the chain field of a subscription by contract. */
import { describe, expect, it } from 'vitest'
import {
  createRuleEngine,
  expandFragments,
  normalizeSchedule,
  parseBlueprint,
  PatchFailureReason,
  PatchOp,
  planScheduleFallback,
  planStepSchedule,
  PlatformEffect,
  resolveStepSchedule,
  SCHEDULE_FALLBACK_MODULE,
  ScheduleMode,
  STORE_ACTION_EFFECT_PREFIX,
  storeActionEffectId,
  TaskPriority,
  type IDescriptor,
  type IEventSubscription,
  type IPartNode
} from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog, ruleDescriptors } from './fixtures/catalog.ts'

/** Descriptors the rules look at: effects, derives and one store namespace. */
const descriptors: IDescriptor[] = [
  { kind: 'effect', id: 'state.patch@1' },
  { kind: 'effect', id: 'part.set-state@1' },
  { kind: 'effect', id: 'cmd.editor.launch@1' },
  { kind: 'effect', id: 'store.cart.add@1' },
  { kind: 'derive', id: 'cart.increment@1', async: false },
  { kind: 'derive', id: 'cart.fetch@1', async: true }
]

/** Catalog of the tests. */
const catalog = createTestCatalog([...ruleDescriptors, ...descriptors])

/** Engine over every built-in rule. */
const engine = createRuleEngine({ rules: builtinRules, catalog })

/** `rule path` of the issues whose rule starts with `prefix`, for a node `n` with one click. */
function issuesOf(subscription: IEventSubscription, prefix: string): string[] {
  /** Node under check. */
  const children: IPartNode[] = [
    { tag: 'btn@1', id: 'n', facets: { events: { click: subscription } } }
  ]
  /** Expanded document. */
  const expanded = expandFragments(
    parseBlueprint({ id: 'bp', version: 1, root: { tag: 'box@1', id: 'root', children } }),
    catalog
  )
  return engine
    .run('authored', parseBlueprint(expanded.blueprint))
    .filter((issue) => issue.rule.startsWith(prefix))
    .map((issue) => `${issue.rule} ${issue.path}`)
}

/** A `state.patch@1` subscription with these ops. */
function patch(ops: unknown[], extra: Partial<IEventSubscription> = {}): IEventSubscription {
  return { handler: 'state.patch@1', args: { ops } as never, ...extra }
}

describe('state.patch@1 contract', () => {
  it('registers the effect id, the op kinds and the failure reasons', () => {
    expect(PlatformEffect.statePatch).toBe('state.patch@1')
    expect(Object.values(PatchOp)).toEqual(['set', 'merge', 'remove', 'insert', 'move'])
    expect(PatchFailureReason.indexAfterStructural).toBe('index-after-structural')
    expect(STORE_ACTION_EFFECT_PREFIX).toBe('store.')
    expect(storeActionEffectId('cart', 'add')).toBe('store.cart.add@1')
    expect(Object.values(ScheduleMode)).toEqual([
      'sync',
      'microtask',
      'task',
      'frame',
      'idle',
      'yield'
    ])
    expect(Object.values(TaskPriority)).toEqual(['user-blocking', 'user-visible', 'background'])
  })

  it('state.patch-op-shape rejects malformed operations and passes good ones', () => {
    expect(
      issuesOf(
        patch([
          { op: 'set', path: 'page.a', value: 1 },
          { op: 'merge', path: 'page.b', value: { x: 1 } },
          { op: 'insert', path: 'page.items', value: 1, before: { key: 'id', value: 1 } },
          {
            op: 'move',
            path: 'page.items',
            from: { index: 0 },
            to: { after: { key: 'id', value: 2 } }
          },
          { op: 'remove', path: 'page.items', match: { key: 'id', value: 3 } }
        ]),
        'state.patch-op-shape'
      )
    ).toEqual([])
    expect(
      issuesOf(
        patch([
          { op: 'set', path: 'page.a', value: 1, update: { derive: 'cart.increment@1' } },
          { op: 'merge', path: 'page.b', value: [1] },
          { op: 'insert', path: 'page.items', value: 1, before: { key: 'id', value: 1 }, index: 0 },
          { op: 'drop', path: 'page.a' }
        ]),
        'state.patch-op-shape'
      )
    ).toEqual([
      'state.patch-op-shape click.args.ops.0',
      'state.patch-op-shape click.args.ops.1',
      'state.patch-op-shape click.args.ops.2',
      'state.patch-op-shape click.args.ops.3'
    ])
  })

  it('state.patch-namespace rejects literal targets in two namespaces', () => {
    expect(
      issuesOf(
        patch([
          { op: 'set', path: 'page.a', value: 1 },
          { op: 'set', path: ['page', { $event: 'k' }], value: 2 }
        ]),
        'state.patch-namespace'
      )
    ).toEqual([])
    expect(
      issuesOf(
        patch([
          { op: 'set', path: 'page.a', value: 1 },
          { op: 'set', path: 'section.b', value: 2 }
        ]),
        'state.patch-namespace'
      )
    ).toEqual(['state.patch-namespace click.args.ops'])
  })

  it('state.patch-update-sync rejects an async derive update', () => {
    /** Update op naming a derive. */
    const update = (derive: string) => ({ op: 'set', path: 'page.n', update: { derive } })
    expect(issuesOf(patch([update('cart.increment@1')]), 'state.patch-update-sync')).toEqual([])
    expect(issuesOf(patch([update('cart.fetch@1')]), 'state.patch-update-sync')).toEqual([
      'state.patch-update-sync click.args.ops.0.update'
    ])
  })

  it('state.patch-index-after-structural rejects index addressing after a structural change', () => {
    /** Cart operations with a remove followed by a move to index 0 of the same array. */
    const example = [
      {
        op: 'set',
        path: 'page.cart.items',
        match: { key: 'id', value: { $event: 'id' } },
        at: 'qty',
        update: { derive: 'cart.increment@1', args: { step: 1 } }
      },
      { op: 'remove', path: 'page.cart.items', match: { key: 'qty', value: 0 } },
      {
        op: 'move',
        path: 'page.cart.items',
        from: { match: { key: 'id', value: { $event: 'id' } } },
        to: { index: 0 }
      },
      { op: 'merge', path: 'page.cart.summary', value: { dirty: true } }
    ]
    expect(issuesOf(patch(example), 'state.patch-index')).toEqual([
      'state.patch-index-after-structural click.args.ops.2'
    ])
    // An index before any structural change of that array is fine.
    expect(
      issuesOf(
        patch([
          { op: 'set', path: 'page.items', index: 0, at: 'qty', value: 2 },
          { op: 'insert', path: 'page.items', value: { id: 9 } },
          { op: 'set', path: 'page.other', index: 0, value: 1 }
        ]),
        'state.patch-index'
      )
    ).toEqual([])
  })

  it('state.store-action-unknown rejects a missing store action', () => {
    expect(issuesOf({ handler: 'store.cart.add@1' }, 'state.store-action')).toEqual([])
    expect(
      issuesOf(
        { handler: 'cmd.editor.launch@1', then: [{ handler: 'store.cart.clear@1' }] },
        'state.store-action'
      )
    ).toEqual(['state.store-action-unknown click.then.0'])
  })
})

describe('step schedule contract', () => {
  it('schedule.literal, schedule.options and schedule.sync-effect', () => {
    expect(
      issuesOf(
        {
          handler: 'cmd.editor.launch@1',
          schedule: { mode: 'task', priority: 'background', delay: 10 },
          then: [
            { handler: 'cmd.editor.launch@1', schedule: 'yield' },
            { handler: 'cmd.editor.launch@1', schedule: { mode: 'idle', timeout: 2000 } }
          ],
          catch: { handler: 'cmd.editor.launch@1', schedule: 'microtask' }
        },
        'schedule.'
      )
    ).toEqual([])
    expect(
      issuesOf(
        {
          handler: 'cmd.editor.launch@1',
          schedule: { $state: 'page.mode' } as never,
          then: [
            {
              handler: 'cmd.editor.launch@1',
              schedule: { mode: 'frame', priority: 'background' } as never
            },
            { handler: 'cmd.editor.launch@1', schedule: { mode: 'task', delay: -1 } },
            { handler: 'cmd.editor.launch@1', schedule: 'later' as never }
          ]
        },
        'schedule.'
      )
    ).toEqual([
      'schedule.literal click.schedule',
      'schedule.options click.then.0.schedule',
      'schedule.options click.then.1.schedule',
      'schedule.options click.then.2.schedule'
    ])
    expect(
      issuesOf({ handler: 'cmd.editor.launch@1', sync: true, schedule: 'task' }, 'schedule.')
    ).toEqual(['schedule.sync-effect click.schedule'])
    expect(
      issuesOf({ handler: 'cmd.editor.launch@1', sync: true, schedule: 'sync' }, 'schedule.')
    ).toEqual([])
  })

  it('resolves schedules for the host; sync and absent run at once', () => {
    expect(resolveStepSchedule(undefined)).toBeUndefined()
    expect(resolveStepSchedule('sync')).toBeUndefined()
    expect(resolveStepSchedule('frame')).toEqual({ mode: 'frame' })
    expect(resolveStepSchedule({ mode: 'task', delay: 50 })).toEqual({ mode: 'task', delay: 50 })
    // Editors write the authored form back.
    expect(normalizeSchedule({ mode: 'yield', delay: 5 })).toBe('yield')
    expect(normalizeSchedule({ mode: 'task', delay: 5, timeout: 1 })).toEqual({
      mode: 'task',
      delay: 5
    })
    expect(normalizeSchedule({ mode: 'sync' })).toBeUndefined()
  })

  it('plans the eject wait of every mode verbatim and deterministically', () => {
    expect(planStepSchedule(undefined)).toEqual({ code: '', wrapsStep: false, requires: [] })
    expect(planStepSchedule('sync')).toEqual({ code: '', wrapsStep: false, requires: [] })
    expect(planStepSchedule('task')).toEqual({
      code: "await scheduler.postTask(() => step(), { priority: 'user-visible', signal })",
      wrapsStep: true,
      requires: ['scheduler.postTask']
    })
    expect(planStepSchedule({ mode: 'task', priority: 'background', delay: 50 }).code).toBe(
      "await scheduler.postTask(() => step(), { priority: 'background', delay: 50, signal })"
    )
    expect(planStepSchedule('yield')).toEqual({
      code: 'await scheduler.yield()',
      wrapsStep: false,
      requires: ['scheduler.yield']
    })
    expect(planStepSchedule('frame').code).toBe(
      'await new Promise((resolve) => requestAnimationFrame(resolve))'
    )
    expect(planStepSchedule('idle').code).toBe(
      'await new Promise((resolve) => requestIdleCallback(resolve))'
    )
    expect(planStepSchedule({ mode: 'idle', timeout: 2000 })).toEqual({
      code: 'await new Promise((resolve) => requestIdleCallback(resolve, { timeout: 2000 }))',
      wrapsStep: false,
      requires: ['requestIdleCallback']
    })
    expect(planStepSchedule('microtask')).toEqual({
      code: 'await new Promise((resolve) => queueMicrotask(resolve))',
      wrapsStep: false,
      requires: ['queueMicrotask']
    })
    expect(planStepSchedule({ mode: 'task', priority: 'background' })).toEqual(
      planStepSchedule({ mode: 'task', priority: 'background' })
    )
  })

  it('plans the local fallback module only for APIs Safari lacks', () => {
    expect(planScheduleFallback(['requestAnimationFrame', 'queueMicrotask'])).toBeUndefined()
    /** Fallback of task, yield and idle waits. */
    const fallback = planScheduleFallback([
      'requestIdleCallback',
      'scheduler.yield',
      'scheduler.postTask'
    ])
    expect(fallback?.module).toBe(SCHEDULE_FALLBACK_MODULE)
    expect(fallback?.code).toContain('scheduler.postTask ??=')
    expect(fallback?.code).toContain('new MessageChannel()')
    expect(fallback?.code).toContain('scheduler.yield ??=')
    expect(fallback?.code).toContain('globalThis.requestIdleCallback ??=')
    // Installers come in a fixed order whatever the input order.
    expect(fallback?.code.indexOf('postTask')).toBeLessThan(fallback?.code.indexOf('yield') ?? 0)
  })
})

describe('source rules cover patch paths', () => {
  it('state.source-write checks every literal patch path', () => {
    expect(
      issuesOf(patch([{ op: 'set', path: 'part.root/n.open', value: true }]), 'state.source-write')
    ).toEqual([])
    expect(
      issuesOf(
        patch([{ op: 'set', path: 'part.root/other.open', value: true }]),
        'state.source-write'
      )
    ).toEqual(['state.source-write click'])
  })
})
