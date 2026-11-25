import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Fixture project with the part packages, shared with the partom-cli tests. */
const PROJECT = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'packages',
  'partom-cli',
  'test',
  'fixtures',
  'remote-modules'
)

/**
 * Request directories of imports. Only this file imports; other files build draft modules in the
 * same fixture project concurrently, so the shared `.partom-tmp` parent may exist meanwhile.
 */
const IMPORTS = join(PROJECT, '.partom-tmp', 'imports')

/** An OpenAPI document with a read, a write and one model; only internal `$ref`s. */
function document(schema: Record<string, unknown>, name = 'Order'): string {
  /** Reference to the model schema. */
  const ref = { $ref: `#/components/schemas/${name}` }
  return JSON.stringify({
    openapi: '3.1.0',
    info: { title: 'Orders', version: '1.0.0' },
    servers: [{ url: 'https://orders.test' }],
    paths: {
      '/orders': {
        get: {
          operationId: 'listOrders',
          tags: ['orders'],
          responses: { '200': { content: { 'application/json': { schema: ref } } } }
        },
        post: {
          operationId: 'createOrder',
          tags: ['orders'],
          requestBody: { content: { 'application/json': { schema: ref } } },
          responses: { '201': { content: { 'application/json': { schema: ref } } } }
        }
      },
      '/health': { get: { operationId: 'health', tags: ['ops'], responses: {} } }
    },
    components: {
      schemas: {
        [name]: schema,
        Customer: { type: 'object', properties: { id: { type: 'string' } } },
        Unused: { type: 'object', properties: { id: { type: 'string' } } }
      }
    }
  })
}

/** Valid order schema; it references `Customer`, so the import must follow `$ref` closure. */
const ORDER = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string' }, customer: { $ref: '#/components/schemas/Customer' } }
}

/** Calls `material.create` with an OpenAPI document. */
function create(
  org: Org,
  text: string,
  id = 'w-shop.orders@1',
  operations = ['listOrders', 'createOrder']
) {
  return org.cmd('material.create', {
    idempotencyKey: key(),
    scope: { level: 'workspace', id: 'shop' },
    note: NOTE,
    openapi: { document: text, format: 'json', operations, id }
  })
}

describe('server-side OpenAPI import', () => {
  it('writes the interface table and the models in one go, without a remote build', async () => {
    const org = await Org.open({ projectDir: PROJECT })
    open.push(org)
    /** Successful import. */
    const imported = await create(org, document(ORDER))
    expect(imported.status).toBe(200)
    expect(imported.body.output.material).toMatchObject({ id: 'w-shop.orders@1', kind: 'http-api' })
    /** The table material. */
    const table = await org.read('material.get', { id: 'w-shop.orders@1' })
    expect(table.workingCopy.module).toBeUndefined()
    expect(table.workingCopy.descriptor).toMatchObject({
      kind: 'http-api',
      id: 'w-shop.orders@1',
      baseUrl: 'https://orders.test',
      operations: {
        listOrders: { kind: 'read', method: 'GET', path: '/orders', tags: ['orders'] },
        createOrder: { kind: 'write', method: 'POST', invalidates: ['orders'] }
      }
    })
    expect(Object.keys(table.workingCopy.descriptor.operations)).toEqual([
      'listOrders',
      'createOrder'
    ])
    expect(table.workingCopy.descriptor.$partom).toBeUndefined()
    /** The model material. */
    const model = await org.read('material.get', { id: 'w-shop.order@1' })
    expect(model.workingCopy.descriptor).toMatchObject({
      kind: 'model',
      id: 'w-shop.order@1',
      model: { key: ['id'] }
    })
    // Only models reachable from the selected operations are written: `Customer` through `Order`,
    // not `Unused`.
    expect((await org.read('material.get', { id: 'w-shop.customer@1' })).material).toMatchObject({
      kind: 'model'
    })
    expect(codeOf(await org.cmd('material.get', { id: 'w-shop.unused@1' }))).toBe(
      'MATERIAL_NOT_FOUND'
    )
    for (const id of ['w-shop.orders@1', 'w-shop.order@1', 'w-shop.customer@1']) {
      /** History of the material: its single first revision. */
      const history = await org.read('material.history', { id })
      expect(history.items).toHaveLength(1)
      expect(history.items[0]).toMatchObject({ origin: 'revise' })
      expect(JSON.stringify(history.items[0])).toContain('"authorKind":"generator"')
      expect(JSON.stringify(history.items[0])).toContain(`"author":"${org.owner.id}"`)
    }
    expect(existsSync(IMPORTS)).toBe(false)
    expect(codeOf(await create(org, document(ORDER)))).toBe('MATERIAL_EXISTS')
  }, 120000)

  it('refuses external references without any request and failed checks without writes', async () => {
    const org = await Org.open({ projectDir: PROJECT })
    open.push(org)
    /** Requests the local server received. */
    let requests = 0
    const server = createServer((_request, response) => {
      requests += 1
      response.end('{}')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const port = (server.address() as { port: number }).port
      const external = await create(org, document({ $ref: `http://127.0.0.1:${port}/order.json` }))
      expect(codeOf(external)).toBe('RESOURCE_IMPORT_REJECTED')
      expect(requests).toBe(0)
    } finally {
      server.close()
    }
    // A schema name that does not make a scoped material name fails the contract check.
    const checked = await create(org, document(ORDER, '9Order'))
    expect(codeOf(checked)).toBe('RESOURCE_IMPORT_REJECTED')
    expect(checked.body.issues).toEqual([{ path: 'w-shop.9-order@1', message: 'scope' }])
    // An operation the document does not have is refused too.
    const unknown = await create(org, document(ORDER), 'w-shop.orders@1', ['missing'])
    expect(codeOf(unknown)).toBe('RESOURCE_IMPORT_REJECTED')
    expect(unknown.body.issues).toEqual([
      { path: 'openapi.operations.0', message: expect.any(String) }
    ])
    expect(await org.keys('w/shop/mat/')).toEqual([])
    expect(await org.keys('w/shop/matx/')).toEqual([])
    expect(existsSync(IMPORTS)).toBe(false)
    await org.cmd('material.create', {
      idempotencyKey: key(),
      scope: { level: 'workspace', id: 'shop' },
      note: NOTE,
      descriptor: {
        kind: 'fragment',
        id: 'w-shop.orders@1',
        fragment: { node: { tag: 'ui.box@1' } }
      }
    })
    expect(codeOf(await create(org, document({ type: 'object' })))).toBe('MATERIAL_EXISTS')
  }, 120000)
})
