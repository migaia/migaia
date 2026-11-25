/* oxlint-disable unicorn/no-thenable -- `then` is the chain field of a subscription by contract. */
import { describe, expect, it } from 'vitest'
import {
  BOUNDARY_FALLBACK_SLOT,
  createRuleEngine,
  expandFragments,
  parseBlueprint,
  type IDescriptor,
  type IEventSubscription,
  type IPartNode
} from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog, ruleDescriptors } from './fixtures/catalog.ts'

/** Error card fragment: a box whose chip shows `title`, reading the boundary address too. */
const errorCard: IDescriptor = {
  kind: 'fragment',
  id: 'error-card@1',
  args: {
    type: 'object',
    additionalProperties: false,
    properties: { title: { type: 'string' } }
  },
  fragment: {
    node: {
      tag: 'box@1',
      id: 'card',
      children: [
        {
          tag: 'chip@1',
          id: 'title',
          facets: { props: { text: { $prop: 'title' }, label: { $prop: 'boundary' } } }
        },
        { tag: 'chip@1', id: 'message', facets: { props: { text: { $error: 'message' } } } },
        {
          tag: 'btn@1',
          id: 'retry',
          when: { $eq: [{ $error: 'code' }, 'X'] },
          facets: {
            events: {
              click: { handler: 'cmd.editor.launch@1', args: { code: { $error: 'code' } } }
            }
          }
        }
      ]
    }
  }
}

/** Fragment declaring a reserved parameter name. */
const reservedCard: IDescriptor = {
  kind: 'fragment',
  id: 'reserved-card@1',
  args: { type: 'object', properties: { error: { type: 'string' } } },
  fragment: { node: { tag: 'box@1' } }
}

/** Effects the navigation rules look at. */
const effects: IDescriptor[] = [
  { kind: 'effect', id: 'router.navigate@1' },
  { kind: 'effect', id: 'part.window.open@1' },
  { kind: 'effect', id: 'cmd.editor.launch@1' },
  { kind: 'modifier', id: 'debounce@1', eventKinds: ['dom', 'custom'], placement: false }
]

/** Catalog of the tests. */
const catalog = createTestCatalog([...ruleDescriptors, errorCard, reservedCard, ...effects])

/** Engine over every built-in rule. */
const engine = createRuleEngine({ rules: builtinRules, catalog })

/** Blueprint with a root box holding `children`. */
function blueprint(children: IPartNode[]) {
  return parseBlueprint({ id: 'bp', version: 1, root: { tag: 'box@1', id: 'root', children } })
}

/** `rule path` pairs of the issues whose rule starts with `prefix`, on the expanded blueprint. */
function issuesOf(children: IPartNode[], prefix: string): string[] {
  /** Expanded document. */
  const expanded = expandFragments(blueprint(children), catalog)
  return [...expanded.issues, ...engine.run('authored', parseBlueprint(expanded.blueprint))]
    .filter((issue) => issue.rule.startsWith(prefix))
    .map((issue) => `${issue.rule} ${issue.address} ${issue.path}`)
}

/** A node `n` with one `click` subscription. */
function clicking(subscription: IEventSubscription): IPartNode[] {
  return [{ tag: 'btn@1', id: 'n', facets: { events: { click: subscription } } }]
}

describe('boundary layer expansion and rules', () => {
  it('expands the fallback under the reserved slot with the boundary address', () => {
    /** Expansion of a guarded section. */
    const expanded = expandFragments(
      blueprint([
        {
          tag: 'box@1',
          id: 'guarded',
          boundary: { fallback: { fragment: 'error-card@1', props: { title: 'Failed' } } },
          children: [{ tag: 'chip@1', id: 'child' }]
        }
      ]),
      catalog
    )
    /** Fallback root node. */
    const root = expanded.index.get(`root/guarded/slot.${BOUNDARY_FALLBACK_SLOT}/error-card`)
    expect(root?.parent).toBe('root/guarded')
    expect(
      expanded.index.get(`root/guarded/slot.${BOUNDARY_FALLBACK_SLOT}/error-card/title`)?.node
        .facets?.props
    ).toEqual({ text: 'Failed', label: 'root/guarded' })
    // The reserved `boundary` parameter is not validated against the fragment's schema.
    expect(expanded.usages).toEqual([
      {
        address: `root/guarded/slot.${BOUNDARY_FALLBACK_SLOT}/error-card`,
        fragmentId: 'error-card@1',
        props: { title: 'Failed' }
      }
    ])
    expect(
      issuesOf(
        [{ tag: 'box@1', id: 'g', boundary: { fallback: { fragment: 'error-card@1' } } }],
        'binding'
      )
    ).toEqual([])
  })

  it('checks the fallback fragment, reserved names and resetOn references', () => {
    expect(
      issuesOf(
        [{ tag: 'box@1', id: 'a', boundary: { fallback: { fragment: 'error-card@1' } } }],
        'boundary.'
      )
    ).toEqual([])
    expect(
      issuesOf(
        [{ tag: 'box@1', id: 'a', boundary: { fallback: { fragment: 'missing@1' } } }],
        'boundary.'
      )
    ).toEqual(['boundary.fallback-fragment root/a fallback.fragment'])
    expect(
      issuesOf(
        [{ tag: 'box@1', id: 'a', boundary: { fallback: { fragment: 'reserved-card@1' } } }],
        'boundary.'
      )
    ).toEqual(['boundary.prop-reserved root/a fallback.fragment'])
    expect(
      issuesOf(
        [
          {
            tag: 'box@1',
            id: 'a',
            boundary: { resetOn: [{ $route: 'path' }, { $state: 'page.k' }] }
          }
        ],
        'boundary.'
      )
    ).toEqual([])
    expect(
      issuesOf(
        [
          {
            tag: 'box@1',
            id: 'a',
            boundary: { resetOn: [{ $route: 'path' }, 'x', { $event: 'a' }] }
          }
        ],
        'boundary.'
      )
    ).toEqual(['boundary.reset-ref root/a resetOn.1', 'boundary.reset-ref root/a resetOn.2'])
  })

  it('allows $error only inside a fallback subtree', () => {
    /** Issues of `$error` in an ordinary node's props and a subscription arg. */
    const outside = issuesOf(
      [
        {
          tag: 'chip@1',
          id: 'plain',
          facets: {
            props: { text: { $error: 'message' } },
            events: { click: { handler: 'cmd.editor.launch@1', args: { m: { $error: 'code' } } } }
          }
        }
      ],
      ''
    ).filter((issue) => issue.includes('root/plain'))
    expect(outside.length).toBeGreaterThan(0)
    /** Issues of the same reads inside the fallback. */
    const inside = issuesOf(
      [{ tag: 'box@1', id: 'g', boundary: { fallback: { fragment: 'error-card@1' } } }],
      ''
    ).filter((issue) => issue.includes(`slot.${BOUNDARY_FALLBACK_SLOT}`))
    expect(inside).toEqual([])
  })
})

describe('navigation rules', () => {
  it('navigate.window-first: opening steps run first and never deferred', () => {
    expect(issuesOf(clicking({ handler: 'part.window.open@1' }), 'navigate.')).toEqual([])
    expect(
      issuesOf(
        clicking({
          handler: 'cmd.editor.launch@1',
          then: [{ handler: 'part.window.open@1' }],
          catch: { handler: 'router.navigate@1', args: { to: '/x', target: '_blank' } }
        }),
        'navigate.'
      )
    ).toEqual([
      'navigate.window-first root/n click.then.0',
      'navigate.window-first root/n click.catch'
    ])
    expect(
      issuesOf(clicking({ handler: 'part.window.open@1', modifiers: ['debounce@1'] }), 'navigate.')
    ).toEqual(['navigate.window-first root/n click'])
    // A `_self` navigation later in the chain is fine.
    expect(
      issuesOf(
        clicking({
          handler: 'cmd.editor.launch@1',
          then: [{ handler: 'router.navigate@1', args: { to: '/x' } }]
        }),
        'navigate.'
      )
    ).toEqual([])
  })

  it('navigate.window-queue: an opening chain never queues', () => {
    expect(
      issuesOf(
        clicking({ handler: 'part.window.open@1', concurrency: 'queue' }),
        'navigate.window-queue'
      )
    ).toEqual(['navigate.window-queue root/n click'])
    expect(
      issuesOf(
        clicking({
          handler: 'router.navigate@1',
          concurrency: 'queue',
          args: { to: '/x', target: 'w' }
        }),
        'navigate.window-queue'
      )
    ).toEqual(['navigate.window-queue root/n click'])
    expect(
      issuesOf(
        clicking({ handler: 'part.window.open@1', concurrency: 'exhaust' }),
        'navigate.window-queue'
      )
    ).toEqual([])
    expect(
      issuesOf(
        clicking({ handler: 'router.navigate@1', concurrency: 'queue', args: { to: '/x' } }),
        'navigate.window-queue'
      )
    ).toEqual([])
  })

  it('both window rules cover a deferring step schedule', () => {
    // window-first: a deferred first opening step.
    expect(
      issuesOf(
        clicking({ handler: 'part.window.open@1', schedule: 'task' }),
        'navigate.window-first'
      )
    ).toEqual(['navigate.window-first root/n click'])
    expect(
      issuesOf(
        clicking({ handler: 'part.window.open@1', schedule: 'sync' }),
        'navigate.window-first'
      )
    ).toEqual([])
    // window-queue: an opening chain carries no deferring schedule on any step.
    expect(
      issuesOf(
        clicking({
          handler: 'part.window.open@1',
          then: [{ handler: 'cmd.editor.launch@1', schedule: { mode: 'idle' } }]
        }),
        'navigate.window-queue'
      )
    ).toEqual(['navigate.window-queue root/n click'])
    expect(
      issuesOf(
        clicking({ handler: 'part.window.open@1', then: [{ handler: 'cmd.editor.launch@1' }] }),
        'navigate.window-queue'
      )
    ).toEqual([])
  })

  it('navigate.href-target, navigate.target-mode and navigate.reload-args', () => {
    /** Issues of one navigate args value. */
    const of = (args: Record<string, unknown>) =>
      issuesOf(clicking({ handler: 'router.navigate@1', args: args as never }), 'navigate.')
    expect(of({ href: 'https://a.test', mode: 'assign' })).toEqual([])
    expect(of({ href: 'https://a.test', target: '_blank' })).toEqual([])
    expect(of({ href: 'https://a.test' })).toEqual(['navigate.href-target root/n click.args.href'])
    expect(of({ href: 'https://a.test', target: '_self', mode: 'push' })).toEqual([
      'navigate.href-target root/n click.args.href'
    ])
    expect(of({ to: '/x', target: '_blank', mode: 'replace' })).toEqual([
      'navigate.target-mode root/n click.args.mode'
    ])
    expect(of({ mode: 'reload' })).toEqual([])
    expect(of({ mode: 'reload', to: '/x', state: {} })).toEqual([
      'navigate.reload-args root/n click.args.to',
      'navigate.reload-args root/n click.args.state'
    ])
  })
})
