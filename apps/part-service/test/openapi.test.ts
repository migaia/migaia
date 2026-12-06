/**
 * The service describes its own HTTP interface at `GET /openapi.json`: every command a caller can
 * reach over HTTP, every byte route, the `TS-Authorization` credential and the failure headers. The
 * document is generated from the command definitions and the route table, so it lists what the
 * service answers and nothing else.
 */
import { Commands } from '@migaia/part-contract/commands'
import { afterEach, describe, expect, it } from 'vitest'
import { Harness } from './identity/harness.ts'

/** One operation of the document. */
type IOperation = {
  readonly operationId: string
  readonly security?: readonly Record<string, unknown>[]
  readonly requestBody?: { readonly content: Record<string, { readonly schema: unknown }> }
  readonly responses: Record<string, unknown>
}

/** The parts of the document the tests read. */
type IDocument = {
  readonly openapi: string
  readonly info: { readonly title: string; readonly version: string }
  readonly paths: Record<string, Record<string, IOperation>>
  readonly components: {
    readonly securitySchemes: Record<string, Record<string, unknown>>
    readonly headers: Record<string, unknown>
    readonly responses: Record<string, { readonly headers: Record<string, unknown> }>
    readonly schemas: Record<string, { readonly required: readonly string[] }>
  }
}

/** Open services closed after each test. */
const open: Harness[] = []

afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

/** The document of a service, read without any credential. */
async function documentOf(dev: boolean): Promise<IDocument> {
  const h = await Harness.open({ dev })
  open.push(h)
  const res = await h.request('GET', '/openapi.json', undefined, { origin: null })
  expect(res.status).toBe(200)
  expect(res.headers.get('content-type')).toContain('application/json')
  return res.body as unknown as IDocument
}

/** Every `$ref` string under `value`, collected into `into`. */
function collectRefs(value: unknown, into: string[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectRefs(item, into)
    return
  }
  if (typeof value !== 'object' || value === null) return
  for (const [key, child] of Object.entries(value)) {
    if (key === '$ref' && typeof child === 'string') into.push(child)
    else collectRefs(child, into)
  }
}

describe('GET /openapi.json', () => {
  it('is an OpenAPI 3.1 document that names the service', async () => {
    const doc = await documentOf(false)
    expect(doc.openapi).toBe('3.1.0')
    expect(doc.info.title).toMatch(/Tianshu/)
    expect(doc.info.version).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('lists every HTTP command once per exit, with its input schema and credential', async () => {
    // A dev service also answers the dev-only commands, so it answers every HTTP command.
    const doc = await documentOf(true)
    /** Exit path prefix of each command level. */
    const prefix = {
      service: '/cmd/',
      tenant: '/t/{tenant}/cmd/',
      workspace: '/t/{tenant}/w/{workspace}/cmd/',
      project: '/t/{tenant}/w/{workspace}/cmd/'
    } as const
    /** Commands a caller can reach over HTTP. */
    const reachable = Object.values(Commands).filter((command) => command.cliOnly !== true)
    expect(reachable.length).toBeGreaterThan(60)
    for (const command of reachable) {
      /** Operation of the command on the exit of its level. */
      const operation = doc.paths[`${prefix[command.level]}${command.name}`]?.post
      expect(operation, command.name).toBeDefined()
      expect(operation!.operationId.startsWith(command.name), command.name).toBe(true)
      /** Schema of the JSON request body. */
      const schema = operation!.requestBody?.content['application/json']?.schema as {
        properties?: Record<string, unknown>
      }
      expect(schema?.properties?.input, command.name).toBeDefined()
      expect(operation!.security, command.name).toEqual(
        command.requires.kind === 'public' ? [] : [{ tsAuthorization: [] }]
      )
    }
    for (const path of Object.keys(doc.paths)) expect(path).not.toContain('org.bootstrap')
  })

  it('lists the byte routes with their methods and path parameters', async () => {
    const doc = await documentOf(false)
    expect(doc.paths['/t/{tenant}/w/{workspace}/p/{project}/tree']?.get).toBeDefined()
    expect(doc.paths['/t/{tenant}/w/{workspace}/p/{project}/tree']?.put).toBeDefined()
    expect(doc.paths['/t/{tenant}/w/{workspace}/p/{project}/tree/blobs/{hash}']?.get).toBeDefined()
    expect(doc.paths['/public/t/{tenant}/a/{hash}']?.get?.security).toEqual([])
    /** Operation ids of the whole document. */
    const ids = Object.values(doc.paths).flatMap((item) =>
      Object.entries(item)
        .filter(([key]) => key !== 'parameters')
        .map(([, operation]) => operation.operationId)
    )
    expect(ids.every((id) => typeof id === 'string' && id !== '')).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('declares the TS-Authorization credential and the failure headers', async () => {
    const doc = await documentOf(false)
    expect(doc.components.securitySchemes.tsAuthorization).toMatchObject({
      type: 'apiKey',
      in: 'header',
      name: 'TS-Authorization'
    })
    expect(Object.keys(doc.components.headers).sort()).toEqual([
      'TS-Error-Code',
      'TS-Error-Message',
      'TS-Request-Id'
    ])
    expect(Object.keys(doc.components.responses.Failure!.headers).sort()).toEqual([
      'TS-Error-Code',
      'TS-Error-Message',
      'TS-Request-Id'
    ])
  })

  it('resolves every reference inside the document', async () => {
    const doc = await documentOf(true)
    /** References used anywhere. */
    const refs: string[] = []
    collectRefs(doc, refs)
    expect(refs.length).toBeGreaterThan(0)
    for (const ref of new Set(refs)) {
      /** Value the reference points at. */
      let target: unknown = doc
      for (const part of ref.replace(/^#\//, '').split('/')) {
        target = (target as Record<string, unknown> | undefined)?.[part]
      }
      expect(target, ref).toBeDefined()
    }
  })

  it('lists the Demo back office API on a dev service only', async () => {
    const plain = await documentOf(false)
    expect(Object.keys(plain.paths).filter((path) => path.startsWith('/demo/'))).toEqual([])
    const dev = await documentOf(true)
    expect(dev.paths['/demo/admin/products']?.get).toBeDefined()
    expect(dev.paths['/demo/admin/orders/{id}/advance']?.post).toBeDefined()
    expect(dev.paths['/demo/admin/products']?.get?.security).toEqual([])
  })

  it('describes a Demo failure by its own body, a bare code and message', async () => {
    const dev = await documentOf(true)
    expect(dev.paths['/demo/admin/products']?.get?.responses.default).toEqual({
      $ref: '#/components/responses/DemoFailure'
    })
    expect(dev.components.schemas.DemoError?.required).toEqual(['code', 'message'])
    expect(dev.components.schemas.Error?.required).toEqual(['error'])
    const plain = await documentOf(false)
    expect(plain.components.responses.DemoFailure).toBeUndefined()
  })
})
