/**
 * Mapping of an OpenAPI document to model descriptions and one interface table (`http-api`) per
 * tag, in document order. Every schema is inlined (no `$ref` is left), so the output is plain data
 * the contract checks and the host's request layer read directly.
 */
import {
  HttpBodyEncoding,
  HttpOperationKind,
  type IHttpOperation,
  type IJsonSchema,
  type IJsonValue
} from '@migaia/part-contract'
import { camel, kebab, NameSpace } from './names.ts'
import {
  isObject,
  pointerSegment,
  RefResolver,
  type IJsonObject,
  type IUncertain
} from './openapi.ts'
import { GeneratedText, ImportReason } from './text.ts'

/** HTTP methods mapped to write operations; fixed size four. */
const MUTATIONS = ['post', 'put', 'patch', 'delete'] as const

/** Body media types by encoding, in preference order; fixed size three. */
const BODY_MEDIA = [
  ['application/json', HttpBodyEncoding.json],
  ['application/x-www-form-urlencoded', HttpBodyEncoding.form],
  ['text/plain', HttpBodyEncoding.text]
] as const

/** Successful response status keys (`200`–`299` and `2XX`). */
const SUCCESS_STATUS = /^2(?:\d\d|XX)$/u

/** One model to write as a `model` description. */
export type IModelPlan = {
  /** Internal reference of the source schema (`#/components/schemas/<name>`). */
  readonly ref: string
  readonly id: string
  readonly file: string
  readonly jsonSchema: IJsonSchema
  readonly key: readonly string[]
  readonly display: Readonly<Record<string, Readonly<Record<string, string>>>>
}

/** One operation of a table, with the `operationId` it came from when the document named one. */
export type IOperationPlan = {
  readonly name: string
  readonly operationId?: string
  readonly operation: IHttpOperation
}

/** Operations of one tag, written to one `http-api` file. */
export type ITablePlan = {
  readonly id: string
  readonly file: string
  readonly operations: IOperationPlan[]
}

/** Everything an import generates. */
export type IImportPlan = {
  readonly title?: string
  readonly baseUrl: string
  readonly models: readonly IModelPlan[]
  readonly tables: readonly ITablePlan[]
  readonly uncertain: IUncertain[]
}

/** Primary key of an object schema: `id`, or a guessed required `…Id` / `…_id` field. */
function keyOf(
  schema: IJsonObject,
  pointer: string,
  uncertain: IUncertain[]
): string[] | undefined {
  /** Declared properties. */
  const properties = isObject(schema.properties) ? schema.properties : {}
  if (Object.hasOwn(properties, 'id')) return ['id']
  /** Required fields. */
  const required = Array.isArray(schema.required) ? schema.required.map(String) : []
  /** Guessed key field. */
  const guess = required.find(
    (field) => /(Id|_id)$/.test(field) && Object.hasOwn(properties, field)
  )
  uncertain.push({
    pointer,
    reason: guess === undefined ? ImportReason.keyMissing : ImportReason.keyGuessed
  })
  return guess === undefined ? undefined : [guess]
}

/** Defines an own enumerable data property safely (avoids invoking `Object.prototype.__proto__`). */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  })
}

/** Display hints of a model's properties, read from its inlined schema. */
function displayOf(schema: IJsonObject): Record<string, Record<string, string>> {
  /** Hints by field. */
  const display: Record<string, Record<string, string>> = {}
  /** Declared properties. */
  const properties = isObject(schema.properties) ? schema.properties : {}
  for (const [field, property] of Object.entries(properties)) {
    if (!isObject(property)) continue
    /** Hint of the field. */
    const hint: Record<string, string> = {}
    if (typeof property.title === 'string') hint.label = property.title
    /** Display format. */
    const format = formatOf(property)
    if (format !== undefined) hint.format = format
    if (Object.keys(hint).length > 0) setOwn(display, field, hint)
  }
  return display
}

/** Display format of a property schema. */
function formatOf(property: IJsonObject): string | undefined {
  if (property.format === 'date') return 'date'
  if (property.format === 'date-time') return 'datetime'
  if (Array.isArray(property.enum)) return 'enum'
  if (property.type === 'number' || property.type === 'integer') return 'number'
  if (property.type === 'boolean') return 'boolean'
  return undefined
}

/** Builds the model plans of `components.schemas`. */
function modelPlans(
  document: IJsonObject,
  resolver: RefResolver,
  ids: NameSpace,
  uncertain: IUncertain[]
): IModelPlan[] {
  /** Schemas of the components. */
  const schemas =
    isObject(document.components) && isObject(document.components.schemas)
      ? document.components.schemas
      : {}
  /** Plans in document order. */
  const plans: IModelPlan[] = []
  for (const [name, schema] of Object.entries(schemas)) {
    /** Pointer of the schema. */
    const pointer = `/components/schemas/${pointerSegment(name)}`
    if (
      !isObject(schema) ||
      (typeof schema.$ref !== 'string' && schema.type !== 'object' && !isObject(schema.properties))
    )
      continue
    /** Inlined schema. */
    const inlined = resolver.inline(schema, pointer)
    if (!isObject(inlined) || (inlined.type !== 'object' && !isObject(inlined.properties))) continue
    /** Primary key inferred from the inlined schema. */
    const key = keyOf(inlined, pointer, uncertain)
    if (key === undefined) continue
    /** Unique kebab name. */
    const base = ids.claim(kebab(name), pointer)
    plans.push({
      ref: `#${pointer}`,
      id: `${base}@1`,
      file: `models/${base}.json`,
      jsonSchema: inlined as IJsonSchema,
      key,
      display: displayOf(inlined)
    })
  }
  return plans
}

/** Parameter lists of an operation by location, with the argument schema they make up. */
type IParameters = {
  readonly path: string[]
  readonly query: string[]
  readonly header: string[]
  readonly properties: Record<string, unknown>
  readonly required: string[]
  readonly requiredSet: Set<string>
}

/** Adds one resolved parameter object to its location list and the argument schema. */
function addParameter(
  parameters: IParameters,
  requiredSet: Set<string>,
  parameter: IJsonObject
): void {
  if (typeof parameter.name !== 'string') return
  if (parameter.in !== 'path' && parameter.in !== 'query' && parameter.in !== 'header') return
  parameters[parameter.in].push(parameter.name)
  setOwn(parameters.properties, parameter.name, parameter.schema ?? {})
  if (
    (parameter.required === true || parameter.in === 'path') &&
    !requiredSet.has(parameter.name)
  ) {
    requiredSet.add(parameter.name)
    parameters.required.push(parameter.name)
  }
}

/**
 * Path, query and header parameters of an operation, deduplicated by `(in, name)` with operation
 * winning.
 */
function parametersOf(
  operation: IJsonObject,
  shared: unknown,
  resolver: RefResolver,
  pointer: string
): IParameters {
  /** Required parameter names already recorded. */
  const requiredSet = new Set<string>()
  /** Collected parameters. */
  const parameters: IParameters = {
    path: [],
    query: [],
    header: [],
    properties: {},
    required: [],
    requiredSet
  }
  /** Deduplicated resolved parameters keyed by `${in}\0${name}` in first-seen order. */
  const byKey = new Map<string, IJsonObject>()
  /** Raw parameter list: path-level first, then the operation's overriding definitions. */
  const raw = [
    ...(Array.isArray(shared) ? shared : []),
    ...(Array.isArray(operation.parameters) ? operation.parameters : [])
  ]
  for (let index = 0; index < raw.length; index += 1) {
    /** Raw parameter entry. */
    const entry = raw[index]
    /** Parameter object, resolved when it is a reference. */
    const parameter =
      isObject(entry) && typeof entry.$ref === 'string'
        ? resolver.target(entry.$ref, `${pointer}/parameters/${index}`)
        : entry
    if (
      !isObject(parameter) ||
      typeof parameter.name !== 'string' ||
      (parameter.in !== 'path' && parameter.in !== 'query' && parameter.in !== 'header')
    )
      continue
    byKey.set(`${parameter.in}\u0000${parameter.name}`, parameter)
  }
  for (const parameter of byKey.values()) addParameter(parameters, requiredSet, parameter)
  return parameters
}

/** Request body schema, encoding and required flag of an operation, when it has a supported one. */
function bodyOf(
  operation: IJsonObject,
  resolver: RefResolver,
  pointer: string
):
  | {
      readonly schema: unknown
      readonly encoding: HttpBodyEncoding
      readonly required: boolean
    }
  | undefined {
  /** Request body, resolved when it is a reference. */
  const body =
    isObject(operation.requestBody) && typeof operation.requestBody.$ref === 'string'
      ? resolver.target(operation.requestBody.$ref, `${pointer}/requestBody`)
      : operation.requestBody
  if (!isObject(body) || !isObject(body.content)) return undefined
  // BODY_MEDIA has a fixed size of three.
  for (const [media, encoding] of BODY_MEDIA) {
    /** Media type entry. */
    const entry = body.content[media]
    if (isObject(entry))
      return { schema: entry.schema ?? {}, encoding, required: body.required === true }
  }
  return undefined
}

/** JSON schema of the first successful JSON response (resolving `$ref`), in document order. */
function resultOf(operation: IJsonObject, resolver: RefResolver, pointer: string): unknown {
  /** Responses of the operation. */
  const responses = isObject(operation.responses) ? operation.responses : {}
  for (const [status, raw] of Object.entries(responses)) {
    if (!SUCCESS_STATUS.test(status)) continue
    /** Response object, resolved when it is a reference. */
    const response =
      isObject(raw) && typeof raw.$ref === 'string'
        ? resolver.target(raw.$ref, `${pointer}/responses/${pointerSegment(status)}`)
        : raw
    if (!isObject(response) || !isObject(response.content)) continue
    /** JSON media type entry. */
    const json = response.content['application/json']
    if (isObject(json) && json.schema !== undefined) return json.schema
  }
  return undefined
}

/** One operation found in `paths`, in document order. */
type IOperation = {
  readonly method: string
  readonly path: string
  readonly operation: IJsonObject
  readonly shared: unknown
  readonly pointer: string
  readonly tag: string
}

/** Every read or write operation of the document, in document order. */
function operationsOf(document: IJsonObject): IOperation[] {
  /** Collected operations. */
  const operations: IOperation[] = []
  for (const [path, item] of Object.entries(document.paths as IJsonObject)) {
    if (!isObject(item)) continue
    for (const [method, operation] of Object.entries(item)) {
      if (
        !isObject(operation) ||
        (method !== 'get' && !(MUTATIONS as readonly string[]).includes(method))
      )
        continue
      /** First tag. */
      const tag =
        Array.isArray(operation.tags) && typeof operation.tags[0] === 'string'
          ? operation.tags[0]
          : GeneratedText.defaultTag
      operations.push({
        method,
        path,
        operation,
        shared: item.parameters,
        pointer: `/paths/${pointerSegment(path)}/${method}`,
        tag
      })
    }
  }
  return operations
}

/** Name of an operation: `operationId`, or the method plus the path segments. */
function operationName(entry: IOperation): string {
  return typeof entry.operation.operationId === 'string'
    ? entry.operation.operationId
    : `${entry.method}-${entry.path.replaceAll(/[{}]/g, '')}`
}

/** `params` of an operation with empty lists left out. */
function paramsOf(
  parameters: IParameters,
  encoding: HttpBodyEncoding | undefined
): IHttpOperation['params'] {
  /** Present lists. */
  const params: { -readonly [K in keyof NonNullable<IHttpOperation['params']>]?: unknown } = {}
  if (parameters.path.length > 0) params.path = parameters.path
  if (parameters.query.length > 0) params.query = parameters.query
  if (parameters.header.length > 0) params.header = parameters.header
  if (encoding !== undefined) params.body = encoding
  return params as IHttpOperation['params']
}

/** Security requirements of an operation (its own, else the document's) as interceptor data. */
function metaOf(document: IJsonObject, operation: IJsonObject): IJsonValue | undefined {
  /** Requirements in effect. */
  const security = operation.security ?? document.security
  return Array.isArray(security) ? { security: security as IJsonValue } : undefined
}

/**
 * The interface table operation of one OpenAPI operation: `GET` without a body is a read tagged
 * with the tag, anything else a write invalidating it. Parameters become `params`, the body
 * `params.body` plus `args.properties.body`, the first 2xx JSON schema `result`.
 */
function operationOf(
  document: IJsonObject,
  entry: IOperation,
  resolver: RefResolver
): IHttpOperation {
  /** Parameters. */
  const parameters = parametersOf(entry.operation, entry.shared, resolver, entry.pointer)
  /** Body schema and encoding. */
  const body = bodyOf(entry.operation, resolver, entry.pointer)
  /** Whether the operation reads. */
  const read = entry.method === 'get' && body === undefined
  /** Argument schema with every reference inlined. */
  const args = resolver.inline(
    {
      type: 'object',
      properties: {
        ...parameters.properties,
        ...(body === undefined ? {} : { body: body.schema })
      },
      required: [
        ...parameters.required,
        ...(body?.required === true && !parameters.requiredSet.has('body') ? ['body'] : [])
      ]
    },
    entry.pointer
  ) as IJsonSchema
  /** Result schema. */
  const result = resultOf(entry.operation, resolver, entry.pointer)
  /** Interceptor data. */
  const meta = metaOf(document, entry.operation)
  return {
    kind: read ? HttpOperationKind.read : HttpOperationKind.write,
    method: entry.method.toUpperCase() as IHttpOperation['method'],
    path: entry.path,
    params: paramsOf(parameters, body?.encoding),
    args,
    ...(result === undefined
      ? {}
      : { result: resolver.inline(result, `${entry.pointer}/responses`) as IJsonSchema }),
    ...(read ? { tags: [entry.tag] } : { invalidates: [entry.tag] }),
    ...(meta === undefined ? {} : { meta })
  }
}

/** Base URL of the tables: the first server URL, or empty when the document names none. */
function baseUrlOf(document: IJsonObject): string {
  /** First server. */
  const server = Array.isArray(document.servers) ? document.servers[0] : undefined
  return isObject(server) && typeof server.url === 'string' ? server.url : ''
}

/** Builds the full import plan. */
export function planImport(document: IJsonObject): IImportPlan {
  /** Report list. */
  const uncertain: IUncertain[] = []
  /** Reference resolver. */
  const resolver = new RefResolver(document, uncertain)
  /** Catalog id space shared by models and tables. */
  const ids = new NameSpace(uncertain, '-')
  /** Operation names, unique across the document so tables can be merged. */
  const names = new NameSpace(uncertain, '')
  /** Models. */
  const models = modelPlans(document, resolver, ids, uncertain)
  /** Tables by tag text, in first-seen order. */
  const tables = new Map<string, ITablePlan>()
  for (const entry of operationsOf(document)) {
    /** Table of the tag. */
    let table = tables.get(entry.tag)
    if (table === undefined) {
      /** Unique kebab name of the table. */
      const base = ids.claim(kebab(entry.tag), entry.pointer)
      table = { id: `${base}@1`, file: `resources/${base}.http-api.json`, operations: [] }
      tables.set(entry.tag, table)
    }
    /** OpenAPI operation id. */
    const operationId = entry.operation.operationId
    table.operations.push({
      name: names.claim(camel(operationName(entry)), entry.pointer),
      ...(typeof operationId === 'string' ? { operationId } : {}),
      operation: operationOf(document, entry, resolver)
    })
  }
  /** Document title. */
  const title = isObject(document.info) ? document.info.title : undefined
  return {
    ...(typeof title === 'string' ? { title } : {}),
    baseUrl: baseUrlOf(document),
    models,
    tables: [...tables.values()],
    uncertain
  }
}
