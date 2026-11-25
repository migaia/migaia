/**
 * Checks of the request layer: interface table (`http-api`) structure, engine option blocks against
 * the core fields and the registered engine namespaces, `$request` outside request definitions and
 * `$value`/`$values` outside query-block callbacks. The same check functions serve blueprint rules,
 * catalog checks (`checkHttpApis`) and the host's install-time check.
 */
import { valueRefKey } from '../binding.ts'
import { checkJsonValue } from '../json-check.ts'
import { isRecord } from '../record.ts'
import {
  HttpBodyEncoding,
  HttpMethod,
  HttpOperationKind,
  QUERY_CALLBACK_FIELDS,
  QUERY_CORE_FIELDS,
  QUERY_CORE_SCHEMA,
  QUERY_NAMESPACE_KIND_NAME,
  RESOURCE_ENGINE_DESCRIPTOR_ID,
  type IQueryNamespaceDescriptor,
  type IResourceEngineDescriptor
} from '../request-layer.ts'
import { defineRule, type IRuleContext } from '../rules.ts'
import type { ICatalogView, IDescriptor, IIssue, IJsonSchema } from '../types.ts'
import { target } from './shared.ts'

/** Rule ids of the request layer; four fixed ids, each also the issue message key. */
export const RequestRule = {
  httpApiOperation: 'http-api.operation',
  requestRefScope: 'request.ref-scope',
  engineField: 'query.engine-field',
  callbackRef: 'query.callback-ref'
} as const

/** One request rule id. */
export type IRequestRule = (typeof RequestRule)[keyof typeof RequestRule]

/** One problem of a request-layer check: rule, dot path and severity. */
export type IRequestProblem = {
  readonly rule: IRequestRule
  readonly path: string
  readonly severity: 'error' | 'warning'
}

/** Where a walk is: whether `$request` and `$value`/`$values` are legal at this point. */
type IRefPlace = { readonly request: boolean; readonly callback: boolean }

/** Outside every request definition and query block. */
const PLAIN: IRefPlace = { request: false, callback: false }

/** Core query fields as a set; nineteen fixed names. */
const CORE_FIELDS: ReadonlySet<string> = new Set(QUERY_CORE_FIELDS)

/** Callback core fields as a set; five fixed names. */
const CALLBACK_FIELDS: ReadonlySet<string> = new Set(QUERY_CALLBACK_FIELDS)

/** Placeholder grammar of operation paths (`{name}`). */
const PLACEHOLDER = /\{([^{}]+)\}/gu

/** Joins a dot path. */
function join(path: string, key: string | number): string {
  return path === '' ? String(key) : `${path}.${key}`
}

/** Adds one error problem. */
function fail(out: IRequestProblem[], rule: IRequestRule, path: string): void {
  out.push({ rule, path, severity: 'error' })
}

/**
 * Walks a value for `$request` and `$value`/`$values` references that are not legal at `place`. A
 * `$derive` reference's args keep the place (they are evaluated where the derive is read).
 * Recursion depth equals value depth; each value is visited once.
 */
export function checkRefPlaces(
  value: unknown,
  path: string,
  place: IRefPlace,
  out: IRequestProblem[]
): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => checkRefPlaces(item, join(path, index), place, out))
    return
  }
  if (!isRecord(value)) return
  /** Reference kind of the value, if it is one. */
  const key = valueRefKey(value)
  if (key === '$request' && !place.request) fail(out, RequestRule.requestRefScope, path)
  if ((key === '$value' || key === '$values') && !place.callback)
    fail(out, RequestRule.callbackRef, path)
  if (
    key !== undefined &&
    key !== '$derive' &&
    key !== '$resource' &&
    key !== '$state' &&
    key !== '$t'
  )
    return
  for (const [name, child] of Object.entries(value))
    checkRefPlaces(child, join(path, name), place, out)
}

/** Descriptor of the active resource engine, when the catalog names one. */
function activeEngine(catalog: ICatalogView): string | undefined {
  return (catalog.get(RESOURCE_ENGINE_DESCRIPTOR_ID) as IResourceEngineDescriptor | undefined)
    ?.engine
}

/** Namespace descriptor of `query.<name>` at its highest major, when registered. */
function namespaceOf(catalog: ICatalogView, name: string): IQueryNamespaceDescriptor | undefined {
  /** Majors registered for the namespace id. */
  const majors = catalog.majors(`query.${name}`)
  /** Highest major (one pass). */
  let highest: number | undefined
  for (const major of majors) if (highest === undefined || major > highest) highest = major
  /** Descriptor at that major. */
  const descriptor = highest === undefined ? undefined : catalog.get(`query.${name}@${highest}`)
  return descriptor?.kind === QUERY_NAMESPACE_KIND_NAME
    ? (descriptor as IQueryNamespaceDescriptor)
    : undefined
}

/** Checks one core field: callbacks are literals or `$derive`, literals match the core schema. */
function checkCoreField(name: string, value: unknown, path: string, out: IRequestProblem[]): void {
  /** Reference kind of the value. */
  const key = valueRefKey(value)
  if (key !== undefined) {
    if (CALLBACK_FIELDS.has(name) && key !== '$derive') fail(out, RequestRule.callbackRef, path)
    else if (!CALLBACK_FIELDS.has(name) && name !== 'enabled')
      fail(out, RequestRule.callbackRef, path)
    checkRefPlaces(value, path, { request: false, callback: true }, out)
    return
  }
  /** Schema of the field. */
  const schema = (QUERY_CORE_SCHEMA.properties as Readonly<Record<string, IJsonSchema>>)[name]
  if (schema !== undefined && checkJsonValue(schema, value) !== undefined)
    fail(out, RequestRule.engineField, path)
  checkRefPlaces(value, path, PLAIN, out)
}

/** Checks one engine namespace block against its registered schema and the active engine. */
function checkNamespace(
  catalog: ICatalogView,
  name: string,
  value: unknown,
  path: string,
  out: IRequestProblem[]
): void {
  /** Registered namespace. */
  const namespace = namespaceOf(catalog, name)
  if (namespace === undefined || !isRecord(value)) {
    fail(out, RequestRule.engineField, path)
    return
  }
  /** Field schemas of the namespace. */
  const fields = (namespace.schema.properties ?? {}) as Readonly<Record<string, IJsonSchema>>
  /** Problems before this namespace's own checks. */
  const before = out.length
  for (const [field, child] of Object.entries(value)) {
    /** Schema of the field. */
    const schema = fields[field]
    if (schema === undefined) fail(out, RequestRule.engineField, join(path, field))
    else if (valueRefKey(child) === undefined && checkJsonValue(schema, child) !== undefined)
      fail(out, RequestRule.engineField, join(path, field))
    checkRefPlaces(child, join(path, field), { request: false, callback: true }, out)
  }
  if (out.length === before && namespace.engine !== activeEngine(catalog))
    out.push({ rule: RequestRule.engineField, path, severity: 'warning' })
}

/**
 * Checks a query block (`query` on a resource binding or `defineResource`, `engine` on an
 * operation): every key is a core field or a registered namespace; namespace fields exist in the
 * namespace schema; a namespace of another engine than the active one is a warning (it has no
 * effect). Linear in the block size.
 */
export function checkQueryBlock(
  catalog: ICatalogView,
  block: unknown,
  path: string,
  out: IRequestProblem[]
): void {
  if (!isRecord(block)) {
    fail(out, RequestRule.engineField, path)
    return
  }
  for (const [name, value] of Object.entries(block))
    if (CORE_FIELDS.has(name)) checkCoreField(name, value, join(path, name), out)
    else checkNamespace(catalog, name, value, join(path, name), out)
}

/** Names of the properties an operation's `args` schema declares. */
function argNames(args: unknown): ReadonlySet<string> {
  /** Properties of the schema. */
  const properties = isRecord(args) && isRecord(args.properties) ? args.properties : {}
  return new Set(Object.keys(properties))
}

/** Checks the `params` lists of an operation against its args and its path placeholders. */
function checkParams(
  operation: Record<string, unknown>,
  path: string,
  out: IRequestProblem[]
): void {
  /** Declared arg names. */
  const names = argNames(operation.args)
  /** Params record. */
  const params = isRecord(operation.params) ? operation.params : {}
  for (const list of ['path', 'query', 'header'] as const) {
    /** Names of one list; the list kinds are a fixed three. */
    const entries = params[list]
    if (entries === undefined) continue
    if (!Array.isArray(entries)) {
      fail(out, RequestRule.httpApiOperation, join(path, `params.${list}`))
      continue
    }
    entries.forEach((entry, index) => {
      if (typeof entry !== 'string' || !names.has(entry))
        fail(out, RequestRule.httpApiOperation, join(path, `params.${list}.${index}`))
    })
  }
  if (
    params.body !== undefined &&
    (!Object.hasOwn(HttpBodyEncoding, String(params.body)) || !names.has('body'))
  )
    fail(out, RequestRule.httpApiOperation, join(path, 'params.body'))
  /** Path params as a set. */
  const pathParams = new Set(Array.isArray(params.path) ? (params.path as unknown[]) : [])
  for (const match of String(operation.path).matchAll(PLACEHOLDER))
    if (!pathParams.has(match[1])) {
      fail(out, RequestRule.httpApiOperation, join(path, 'path'))
      break
    }
}

/** Checks the kind, method, path and tag lists of an operation. */
function checkShape(
  operation: Record<string, unknown>,
  path: string,
  out: IRequestProblem[]
): void {
  if (!Object.hasOwn(HttpOperationKind, String(operation.kind)))
    fail(out, RequestRule.httpApiOperation, join(path, 'kind'))
  if (!Object.hasOwn(HttpMethod, String(operation.method)))
    fail(out, RequestRule.httpApiOperation, join(path, 'method'))
  if (typeof operation.path !== 'string' || !operation.path.startsWith('/'))
    fail(out, RequestRule.httpApiOperation, join(path, 'path'))
  if (!isRecord(operation.args)) fail(out, RequestRule.httpApiOperation, join(path, 'args'))
}

/** Checks `tags` (reads only) and `invalidates` (writes only). */
function checkTags(operation: Record<string, unknown>, path: string, out: IRequestProblem[]): void {
  if (operation.kind === 'read' && operation.invalidates !== undefined)
    fail(out, RequestRule.httpApiOperation, join(path, 'invalidates'))
  if (operation.kind === 'write' && operation.tags !== undefined)
    fail(out, RequestRule.httpApiOperation, join(path, 'tags'))
  if (operation.kind === 'write' && operation.paging !== undefined)
    fail(out, RequestRule.httpApiOperation, join(path, 'paging'))
}

/** Checks one operation: shape, params, tags, reference places and the engine block. */
function checkOperation(
  catalog: ICatalogView | undefined,
  operation: unknown,
  path: string,
  out: IRequestProblem[]
): void {
  if (!isRecord(operation)) {
    fail(out, RequestRule.httpApiOperation, path)
    return
  }
  checkShape(operation, path, out)
  if (typeof operation.path === 'string') checkParams(operation, path, out)
  checkTags(operation, path, out)
  for (const field of ['headers', 'query'] as const)
    checkRefPlaces(operation[field], join(path, field), { request: true, callback: false }, out)
  checkRefPlaces(operation.meta, join(path, 'meta'), PLAIN, out)
  if (operation.engine !== undefined && catalog !== undefined)
    checkQueryBlock(catalog, operation.engine, join(path, 'engine'), out)
}

/**
 * Problems of an interface table: base URL, operation shapes, params naming declared args, path
 * placeholders named in `params.path`, `tags` only on reads and `invalidates` only on writes,
 * `$request` only in `headers` and `query`. With a catalog, also the operations' engine blocks.
 * Collects every problem; linear in the descriptor size.
 */
export function checkHttpApiDescriptor(
  descriptor: IDescriptor,
  catalog?: ICatalogView
): readonly IRequestProblem[] {
  /** Collected problems. */
  const out: IRequestProblem[] = []
  /** Record view of the descriptor. */
  const record = descriptor as unknown as Record<string, unknown>
  if (typeof record.baseUrl !== 'string' && valueRefKey(record.baseUrl) === undefined)
    fail(out, RequestRule.httpApiOperation, 'baseUrl')
  checkRefPlaces(record.baseUrl, 'baseUrl', PLAIN, out)
  checkRefPlaces(record.headers, 'headers', { request: true, callback: false }, out)
  checkRefPlaces(record.meta, 'meta', PLAIN, out)
  if (!isRecord(record.operations) || Object.keys(record.operations).length === 0) {
    fail(out, RequestRule.httpApiOperation, 'operations')
    return out
  }
  for (const [name, operation] of Object.entries(record.operations))
    checkOperation(catalog, operation, `operations.${name}`, out)
  return out
}

/**
 * Catalog check of every interface table (run once per `partom doctor`, like `checkModels`): issues
 * are addressed by the table id. One pass over the catalog and each table.
 */
export function checkHttpApis(catalog: ICatalogView): IIssue[] {
  /** Collected issues. */
  const issues: IIssue[] = []
  for (const descriptor of catalog.all()) {
    if (descriptor.kind !== 'http-api') continue
    for (const problem of checkHttpApiDescriptor(descriptor, catalog))
      issues.push({
        address: descriptor.id,
        facet: 'http-api',
        path: problem.path,
        code: problem.rule,
        rule: problem.rule,
        messageKey: problem.rule,
        severity: problem.severity
      })
  }
  return issues
}

/** Value layers and fields of a node the reference walk covers; fixed size seven. */
const NODE_FIELDS = ['props', 'attrs', 'aria', 'data', 'style', 'events', 'form'] as const

/**
 * Problems of one node's metadata: resource bindings' `query` blocks, `$request` anywhere and
 * `$value`/`$values` outside query-block callbacks. Linear in the node's metadata size.
 */
function nodeProblems(context: IRuleContext<unknown>): IRequestProblem[] {
  /** Node under check. */
  const { node } = target(context)
  /** Collected problems. */
  const out: IRequestProblem[] = []
  checkRefPlaces(node.when, 'when', PLAIN, out)
  for (const field of NODE_FIELDS) {
    /** Values of the field. */
    const values = (node.facets as Record<string, unknown> | undefined)?.[field]
    if (!isRecord(values)) continue
    for (const [key, value] of Object.entries(values)) {
      if (isRecord(value) && typeof value.$resource === 'string' && value.query !== undefined) {
        const { query, ...rest } = value
        checkQueryBlock(context.catalog, query, `${field}.${key}.query`, out)
        checkRefPlaces(rest, `${field}.${key}`, PLAIN, out)
        continue
      }
      checkRefPlaces(value, `${field}.${key}`, PLAIN, out)
    }
  }
  return out
}

/** Reports the node problems of one rule. */
function reportRule(context: IRuleContext<unknown>, rule: IRequestRule): void {
  for (const problem of nodeProblems(context))
    if (problem.rule === rule)
      context.report({
        address: context.address as string,
        facet: problem.path.split('.')[0] as string,
        path: problem.path,
        messageKey: rule,
        severity: problem.severity
      })
}

/** Builds one part-scope request rule. */
function requestRule(rule: IRequestRule) {
  return defineRule({
    id: rule,
    scope: 'part',
    phase: ['authored', 'resolved'],
    severity: 'error',
    check: (context) => reportRule(context, rule)
  })
}

/** Blueprint rules of the request layer; three rules (the table rule runs on descriptors). */
export const requestRules = [
  requestRule(RequestRule.requestRefScope),
  requestRule(RequestRule.callbackRef),
  requestRule(RequestRule.engineField)
]
