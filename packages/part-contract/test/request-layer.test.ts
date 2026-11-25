import { describe, expect, it } from 'vitest'
import {
  checkHttpApiDescriptor,
  checkHttpApis,
  createRuleEngine,
  hashBytes,
  parseBlueprint,
  PlatformQueryEffect,
  PlatformQueryResource,
  ProviderLayer,
  QUERY_CORE_FIELDS,
  QueryEvent,
  RequestStage,
  RESOURCE_ENGINE_DESCRIPTOR_ID,
  toRuntimeDataDefinition,
  type IDescriptor,
  type IPartNode
} from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

/** A valid interface table with one read and one write operation. */
const orders = {
  kind: 'http-api',
  id: 'orders@1',
  baseUrl: { $state: 'env.ordersApi' },
  headers: { 'x-tenant': { $state: 'tenant.id' } },
  operations: {
    list: {
      kind: 'read',
      method: 'GET',
      path: '/orders/{shop}',
      params: { path: ['shop'], query: ['status'] },
      args: {
        type: 'object',
        properties: { shop: { type: 'string' }, status: { enum: ['open', 'closed'] } }
      },
      tags: ['orders'],
      engine: { staleTime: 30000 }
    },
    create: {
      kind: 'write',
      method: 'POST',
      path: '/orders',
      params: { body: 'json' },
      args: { type: 'object', properties: { body: { type: 'object' } } },
      headers: {
        'x-sign': {
          $derive: 'sign@1',
          args: { method: { $request: 'method' }, body: { $request: 'bodyText' } }
        }
      },
      invalidates: ['orders']
    }
  }
} as unknown as IDescriptor

/** Copy of `orders` with one operation replaced. */
function withOperation(name: string, operation: unknown): IDescriptor {
  /** Operations of the copy. */
  const operations = { ...(orders as unknown as { operations: object }).operations }
  return { ...orders, operations: { ...operations, [name]: operation } } as unknown as IDescriptor
}

/** Rule and path of each problem. */
function problemsOf(descriptor: IDescriptor): string[] {
  return checkHttpApiDescriptor(descriptor).map((problem) => `${problem.rule} ${problem.path}`)
}

/** Namespace descriptor of a query engine adapter. */
const tanstackNamespace = {
  kind: 'query-namespace',
  id: 'query.tanstack@1',
  namespace: 'tanstack',
  engine: 'tanstack',
  schema: { type: 'object', properties: { networkMode: { type: 'string' } } }
} as unknown as IDescriptor

/** Descriptor of a resource engine. */
function engine(name: string, builtin = false): IDescriptor {
  return {
    kind: 'resource-engine',
    id: RESOURCE_ENGINE_DESCRIPTOR_ID,
    engine: name,
    builtin
  } as never
}

/** Catalog descriptors of the node rule checks. */
const base: readonly IDescriptor[] = [
  { kind: 'part', id: 'box@1' },
  { kind: 'resource', id: 'list@1' },
  { kind: 'derive', id: 'pick@1' },
  { kind: 'effect', id: 'eff@1' },
  tanstackNamespace
]

/** Rule ids and severities reported for a node over a catalog. */
function nodeIssues(root: IPartNode, descriptors: readonly IDescriptor[] = base): string[] {
  return createRuleEngine({ rules: builtinRules, catalog: createTestCatalog(descriptors) })
    .run('resolved', parseBlueprint({ id: 'bp', version: 1, root }))
    .map((issue) => `${issue.rule} ${issue.severity}`)
}

describe('request layer contract', () => {
  it('declares the constant tables', () => {
    expect(Object.keys(RequestStage)).toEqual(['prepare', 'auth', 'sign', 'observe'])
    expect(Object.keys(ProviderLayer)).toEqual(['client', 'context', 'engine', 'devtools'])
    expect(Object.values(QueryEvent)).toContain('mutation:settled')
    expect(Object.values(PlatformQueryEffect)).toContain('query.set-data@1')
    expect(Object.values(PlatformQueryEffect)).toHaveLength(19)
    expect(Object.values(QueryEvent)).toContain('request:deps-change')
    expect(Object.values(PlatformQueryResource)).toHaveLength(7)
    expect(QUERY_CORE_FIELDS).toContain('staleTime')
    expect(QUERY_CORE_FIELDS).toHaveLength(19)
  })

  it('checks http-api operations: params, placeholders, tags and invalidates', () => {
    expect(problemsOf(orders)).toEqual([])
    expect(
      problemsOf(
        withOperation('get', {
          kind: 'read',
          method: 'GET',
          path: '/orders/{id}/{shop}',
          params: { path: ['id'], query: ['missing'] },
          args: { type: 'object', properties: { id: { type: 'string' } } },
          invalidates: ['orders']
        })
      )
    ).toEqual([
      'http-api.operation operations.get.params.query.0',
      'http-api.operation operations.get.path',
      'http-api.operation operations.get.invalidates'
    ])
    expect(
      problemsOf(
        withOperation('remove', {
          kind: 'write',
          method: 'DELETE',
          path: '/orders',
          args: { type: 'object' },
          tags: ['orders']
        })
      )
    ).toEqual(['http-api.operation operations.remove.tags'])
    expect(problemsOf({ ...orders, baseUrl: { $request: 'url' } } as never)).toEqual([
      'request.ref-scope baseUrl'
    ])
  })

  it('accepts http-api as a data definition kind', async () => {
    /** Revision hash of the descriptor bytes. */
    const revision = await hashBytes(new TextEncoder().encode(JSON.stringify(orders)))
    /** Scoped copy of the interface table. */
    const scoped = { ...orders, id: 't-acme.orders@1' } as IDescriptor
    expect(
      toRuntimeDataDefinition({ kind: 'http-api', id: scoped.id, revision, descriptor: scoped })
        .descriptor.kind
    ).toBe('http-api')
  })

  it('reports `$request` outside request definitions and `$value` outside query blocks', () => {
    expect(
      nodeIssues({
        tag: 'box@1',
        facets: { props: { rows: { $resource: 'list@1', params: { m: { $request: 'method' } } } } }
      })
    ).toContain('request.ref-scope error')
    expect(nodeIssues({ tag: 'box@1', facets: { props: { v: { $value: '' } } } })).toContain(
      'query.callback-ref error'
    )
    expect(
      nodeIssues({
        tag: 'box@1',
        facets: {
          props: {
            rows: {
              $resource: 'list@1',
              query: { select: { $derive: 'pick@1', args: { list: { $value: '' } } } }
            }
          }
        }
      })
    ).toEqual([])
    expect(
      nodeIssues({
        tag: 'box@1',
        facets: {
          props: { rows: { $resource: 'list@1', query: { select: { $state: 'page.x' } } } }
        }
      })
    ).toEqual(['query.callback-ref error'])
  })

  it('checks query blocks against core fields and registered engine namespaces', () => {
    /** Node binding a resource with the given query block. */
    const bound = (query: unknown): IPartNode => ({
      tag: 'box@1',
      facets: { props: { rows: { $resource: 'list@1', query } } }
    })
    expect(nodeIssues(bound({ staleTime: 5, tanstack: { networkMode: 'always' } }))).toEqual([
      'query.engine-field warning'
    ])
    expect(
      nodeIssues(bound({ tanstack: { networkMode: 'always' } }), [...base, engine('tanstack')])
    ).toEqual([])
    expect(nodeIssues(bound({ tanstack: { bogus: 1 } }), [...base, engine('tanstack')])).toEqual([
      'query.engine-field error'
    ])
    expect(nodeIssues(bound({ mode: 'infinite' }))).toEqual([])
    expect(nodeIssues(bound({ mode: 'suspense' }))).toEqual([])
    expect(nodeIssues(bound({ mode: 'eager' }))).toEqual(['query.engine-field error'])
    expect(nodeIssues(bound({ stale: 1 }))).toEqual(['query.engine-field error'])
    expect(nodeIssues(bound({ ahooks: { manual: true } }))).toEqual(['query.engine-field error'])
  })

  it('checks http-api descriptors of a catalog, including engine blocks', () => {
    /** Catalog with the table and a broken engine block. */
    const catalog = createTestCatalog([
      tanstackNamespace,
      withOperation('feed', {
        kind: 'read',
        method: 'GET',
        path: '/feed',
        args: { type: 'object' },
        engine: { tanstack: { bogus: 1 } }
      })
    ])
    expect(
      checkHttpApis(catalog).map((issue) => `${issue.rule} ${issue.address} ${issue.path}`)
    ).toEqual(['query.engine-field orders@1 operations.feed.engine.tanstack.bogus'])
  })
})
