/**
 * Binding a prop replaces its literal value, and unbinding drops the binding; a node left with no
 * literal props or no bindings carries no empty `props` or `bind` object, as a hand-written node
 * would not.
 */
import { describe, expect, it } from 'vitest'
import { applyNodePatch } from '../src/helpers/draft-ops.ts'
import { locate } from '../src/helpers/tree.ts'
import type { IPage } from '../src/helpers/types.ts'

/** Page with one text node holding a literal text. */
const PAGE = {
  id: 'home',
  route: '/',
  root: {
    id: 'home-root',
    part: 'shadcn:stack',
    children: [{ id: 'label', part: 'shadcn:text', props: { text: 'Draft' } }]
  }
} as unknown as IPage

/** Binding of the text node in the tests. */
const BINDING = { derive: 'paged-orders', select: 'label' }

describe('bind patch', () => {
  it('drops the props object once its last literal prop is bound', () => {
    /** Page after binding the text. */
    const bound = applyNodePatch(PAGE, 'label', { op: 'bind', name: 'text', binding: BINDING })
    expect(locate(bound!.root, 'label')?.node).toEqual({
      id: 'label',
      part: 'shadcn:text',
      bind: { text: BINDING }
    })
  })

  it('drops the bind object once its last binding is removed', () => {
    /** Page after binding then unbinding the text. */
    const bound = applyNodePatch(PAGE, 'label', { op: 'bind', name: 'text', binding: BINDING })
    /** Page after unbinding. */
    const unbound = applyNodePatch(bound!, 'label', {
      op: 'bind',
      name: 'text',
      binding: undefined
    })
    expect(locate(unbound!.root, 'label')?.node).toEqual({ id: 'label', part: 'shadcn:text' })
  })

  it('drops the bind object once a literal replaces its last binding', () => {
    /** Page after binding the text. */
    const bound = applyNodePatch(PAGE, 'label', { op: 'bind', name: 'text', binding: BINDING })
    /** Page after typing a literal text again. */
    const typed = applyNodePatch(bound!, 'label', { op: 'prop', name: 'text', value: 'Final' })
    expect(locate(typed!.root, 'label')?.node).toEqual({
      id: 'label',
      part: 'shadcn:text',
      props: { text: 'Final' }
    })
  })
})
