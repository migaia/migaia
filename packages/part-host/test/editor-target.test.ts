/**
 * What the editor opens for an address: pages, page nodes, project fragments and the units its
 * config editor edits; library items and everything else have no place to open.
 */
import { describe, expect, it } from 'vitest'
import { editorTarget } from '../src/editor-target.ts'

describe('editorTarget', () => {
  it.each([
    ['page:orders', { kind: 'page', pageId: 'orders' }],
    ['node:orders/orders-table', { kind: 'page', pageId: 'orders', nodeId: 'orders-table' }],
    [
      'node:orders/orders-table#on.click',
      { kind: 'page', pageId: 'orders', nodeId: 'orders-table' }
    ],
    ['fragment:currency-switch', { kind: 'fragment', fragmentId: 'currency-switch' }],
    ['node:fragment:currency-switch/toggle', { kind: 'fragment', fragmentId: 'currency-switch' }],
    ['store:orders', { kind: 'unit', unitKind: 'store', unitId: 'orders' }],
    ['messages:admin#orders.title', { kind: 'unit', unitKind: 'messages', unitId: 'admin' }]
  ])('opens %s', (address, target) => {
    expect(editorTarget(address)).toEqual(target)
  })

  it.each([
    'part:shadcn:button',
    'fragment:shadcn:top-nav',
    'node:fragment:shadcn:top-nav/top-nav-bar',
    'helper:format',
    'theme:tianshu',
    'slot:shadcn:top-nav#brand',
    'node:orders',
    '',
    'https://evil.example.com'
  ])('has nothing to open for "%s"', (address) => {
    expect(editorTarget(address)).toBeUndefined()
  })
})
