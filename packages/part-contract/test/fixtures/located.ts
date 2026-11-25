import type { IBlueprint, IDescriptor } from '../../src/index.ts'

/** A valid content hash used by asset references. */
export const ASSET_HASH = `sha256-${'B'.repeat(43)}`

/** Catalog descriptors of the reference fixtures. */
export const locatedDescriptors: readonly IDescriptor[] = [
  { kind: 'part', id: 'box@1' },
  { kind: 'part', id: 'chip@1' },
  { kind: 'part', id: 'list@1' },
  { kind: 'effect', id: 'eff@1' },
  { kind: 'modifier', id: 'stop@1', eventKinds: ['dom'], placement: false },
  { kind: 'modifier', id: 'outside@1', eventKinds: ['dom'], placement: true },
  { kind: 'resource', id: 'orders@1' },
  { kind: 'resource', id: 'rows@1' },
  { kind: 'derive', id: 'label@1' },
  { kind: 'derive', id: 'is-open@1' },
  { kind: 'event-source', id: 'visible@1', event: 'visible' } as IDescriptor,
  { kind: 'motion-preset', id: 'pop@1' },
  { kind: 'motion-preset', id: 'fade@1' },
  {
    kind: 'fragment',
    id: 'card-frag@1',
    fragment: { node: { tag: 'box@1', children: [{ tag: 'button@1' }] } }
  }
]

/**
 * Blueprint without motion state bindings, so the string mode result is the same before and after
 * the located mode was added. Slots precede children in the breadth-first string walk.
 */
export const legacyBlueprint: IBlueprint = {
  id: 'legacy',
  version: 1,
  root: {
    tag: 'box@1',
    id: 'root',
    facets: {
      props: {
        rows: { $resource: 'orders@1', params: { status: { $state: 'page.filter.status' } } },
        label: { $derive: 'label@1' }
      },
      events: {
        click: { handler: 'eff@1' },
        'click.outside': { handler: 'eff@1', modifiers: ['stop@1'] },
        visible: { handler: 'eff@1' }
      },
      motion: { enter: { preset: 'pop@1' } },
      slots: { side: [{ tag: 'chip@1', id: 'side' }] }
    },
    children: [
      { tag: 'chip@1', id: 'a', children: [{ tag: 'chip@1', id: 'deep' }] },
      {
        tag: 'list@1',
        id: 'b',
        template: {
          itemKey: 'id',
          items: { $resource: 'rows@1' },
          node: { tag: 'chip@1', id: 'row' }
        }
      }
    ]
  }
}
