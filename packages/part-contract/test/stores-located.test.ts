import { describe, expect, it } from 'vitest'
import { collectStores, type IBlueprint } from '../src/index.ts'

/** Blueprint binding a default namespace through a prop, a resource parameter and template rows. */
const blueprint: IBlueprint = {
  id: 'st',
  version: 1,
  root: {
    tag: 'box@1',
    id: 'root',
    facets: {
      props: {
        filter: { $state: 'page.filter' },
        rows: { $resource: 'orders@1', params: { status: { $state: 'filters.status' } } }
      }
    },
    children: [
      {
        tag: 'list@1',
        id: 'list',
        template: { itemKey: 'id', items: { $state: 'page.rows' }, node: { tag: 'chip@1' } }
      }
    ]
  }
}

describe('collectStores located mode', () => {
  it('reports default namespaces with paths in document order', () => {
    expect(collectStores([blueprint])).toEqual(['filters'])
    expect(collectStores([blueprint], { located: true })).toEqual([
      {
        id: 'page',
        kind: 'state',
        blueprint: 'st',
        address: 'root',
        path: '/facets/props/filter',
        statePath: 'page.filter'
      },
      {
        id: 'filters',
        kind: 'state',
        blueprint: 'st',
        address: 'root',
        path: '/facets/props/rows/params/status',
        statePath: 'filters.status'
      },
      {
        id: 'page',
        kind: 'state',
        blueprint: 'st',
        address: 'root/list',
        path: '/template/items',
        statePath: 'page.rows'
      }
    ])
  })
})
