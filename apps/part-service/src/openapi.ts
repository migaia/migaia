/**
 * Builds the OpenAPI document of the service from what the service answers: the command definitions
 * with their exits, the attached byte routes and, on a dev service, the Demo back office API. The
 * document is never written by hand, so it cannot list a path the service lacks.
 */
import { toCatalogSchema } from '@migaia/part-contract'
import type { ICommandDefinition } from '@migaia/part-contract/commands'
import { DEMO_ADMIN_MOUNT, DEMO_ADMIN_ROUTES } from './demo-admin/text.ts'
import { ERROR_SOURCE } from './error-code.ts'
import {
  OPENAPI_JSON,
  OPENAPI_SECURITY,
  OPENAPI_VERSION,
  OpenApiHeader,
  OpenApiTag,
  OpenApiText
} from './openapi-text.ts'

/** A JSON object of the document. */
type INode = Record<string, unknown>

/** Exit a command is called on. */
export type IOpenApiExit = 'service' | 'tenant' | 'workspace'

/** One command with the exits that answer it. */
export type IOpenApiCommand = {
  readonly definition: ICommandDefinition
  readonly exits: readonly IOpenApiExit[]
}

/** One attached byte route. */
export type IOpenApiRoute = {
  readonly id: string
  readonly method: string
  /** Path segments; `:name` is a parameter. */
  readonly pattern: readonly string[]
  /** `public` reads no credential, `optional` answers with or without one. */
  readonly credential: 'public' | 'optional' | 'required'
}

/** Everything the document is built from. */
export type IOpenApiSource = {
  readonly version: string
  readonly commands: readonly IOpenApiCommand[]
  readonly routes: readonly IOpenApiRoute[]
  /** Whether the service answers the Demo back office API. */
  readonly demo: boolean
}

/** Path of each exit up to the command name; three fixed exits. */
const EXIT_PREFIX: Readonly<Record<IOpenApiExit, readonly string[]>> = {
  service: [],
  tenant: ['t', ':tenant'],
  workspace: ['t', ':tenant', 'w', ':workspace']
}

/** Component name of the failure response of the service. */
const FAILURE = 'Failure'

/** Component name of the failure response of the Demo back office API. */
const DEMO_FAILURE = 'DemoFailure'

/** Component name of the failure body of the Demo back office API. */
const DEMO_ERROR = 'DemoError'

/** Security requirement of an operation that needs the credential. */
const SECURED: readonly INode[] = [{ [OPENAPI_SECURITY]: [] }]

/** Reference to a named component. */
function ref(kind: string, name: string): INode {
  return { $ref: `#/components/${kind}/${name}` }
}

/** The failure headers plus the request id, as references. */
function failureHeaders(): INode {
  return {
    [OpenApiHeader.requestId]: ref('headers', OpenApiHeader.requestId),
    [OpenApiHeader.errorCode]: ref('headers', OpenApiHeader.errorCode),
    [OpenApiHeader.errorMessage]: ref('headers', OpenApiHeader.errorMessage)
  }
}

/** Responses of an operation: one success with `content`, and the shared failure. */
function responses(description: string, content?: INode, failure = FAILURE): INode {
  return {
    '200': {
      description,
      headers: { [OpenApiHeader.requestId]: ref('headers', OpenApiHeader.requestId) },
      ...(content === undefined ? {} : { content })
    },
    default: ref('responses', failure)
  }
}

/** Description of a path parameter by name. */
function parameterText(name: string): string {
  if (name === 'tenant') return OpenApiText.tenant
  if (name === 'workspace') return OpenApiText.workspace
  return OpenApiText.parameter(name)
}

/** Words of a camel-case route id, first one capitalised (`treeBlobRead` gives `Tree blob read`). */
function summaryOf(id: string): string {
  /** Lower-cased words. */
  const words = id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`
}

/**
 * Collects the paths of the document. An operation is added once per path and method; a second one
 * for the same pair is ignored, which keeps a command ahead of a byte route alias of its path.
 */
class OpenApiPaths {
  /** Path items by path. */
  readonly #items = new Map<string, INode>()

  /** Adds `operation` at `segments`; `:name` segments become `{name}` path parameters. */
  add(segments: readonly string[], method: string, operation: INode): void {
    /** Parameters of the path. */
    const parameters: INode[] = []
    /** Path with `{name}` parameters. */
    let path = ''
    for (const segment of segments) {
      if (!segment.startsWith(':')) {
        path += `/${segment}`
        continue
      }
      /** Parameter name. */
      const name = segment.slice(1)
      path += `/{${name}}`
      parameters.push({
        name,
        in: 'path',
        required: true,
        description: parameterText(name),
        schema: { type: 'string' }
      })
    }
    /** Path item, created with its parameters on first use. */
    let item = this.#items.get(path)
    if (item === undefined) {
      item = parameters.length > 0 ? { parameters } : {}
      this.#items.set(path, item)
    }
    /** Method key of the path item. */
    const key = method.toLowerCase()
    if (item[key] === undefined) item[key] = operation
  }

  /** The `paths` object. */
  toJSON(): INode {
    return Object.fromEntries(this.#items)
  }
}

/** Operation of one command on one exit. */
function commandOperation(definition: ICommandDefinition, operationId: string): INode {
  return {
    operationId,
    summary: definition.title,
    description: definition.description,
    tags: [definition.name.slice(0, definition.name.indexOf('.'))],
    security: definition.requires.kind === 'public' ? [] : SECURED,
    requestBody: {
      required: true,
      content: {
        [OPENAPI_JSON]: {
          schema: {
            type: 'object',
            required: ['input'],
            properties: { input: toCatalogSchema(definition.input) }
          }
        }
      }
    },
    responses: responses(OpenApiText.commandOk, {
      [OPENAPI_JSON]: {
        schema: {
          type: 'object',
          required: ['output'],
          properties: { output: toCatalogSchema(definition.output) }
        }
      }
    })
  }
}

/** Adds every command on each of its exits, and the command listing of the three exits. */
function addCommands(paths: OpenApiPaths, commands: readonly IOpenApiCommand[]): void {
  for (const command of commands) {
    /** Name of the command. */
    const name = command.definition.name
    // At most three exits per command.
    for (const [index, exit] of command.exits.entries()) {
      paths.add(
        [...EXIT_PREFIX[exit], 'cmd', name],
        'POST',
        commandOperation(
          command.definition,
          index === 0 ? name : OpenApiText.exitOperation(name, exit)
        )
      )
    }
  }
  // Three fixed exits.
  for (const exit of Object.keys(EXIT_PREFIX) as IOpenApiExit[]) {
    paths.add([...EXIT_PREFIX[exit], 'commands'], 'GET', {
      operationId: OpenApiText.listingOperation(exit),
      summary: OpenApiText.listing,
      tags: [OpenApiTag.commands],
      security: exit === 'service' ? [{}, ...SECURED] : SECURED,
      responses: responses(OpenApiText.commandOk)
    })
  }
}

/** Adds the attached byte routes. */
function addRoutes(paths: OpenApiPaths, routes: readonly IOpenApiRoute[]): void {
  for (const route of routes) {
    paths.add(route.pattern, route.method, {
      operationId: route.id,
      summary: summaryOf(route.id),
      tags: [OpenApiTag.routes],
      security:
        route.credential === 'public'
          ? []
          : route.credential === 'optional'
            ? [{}, ...SECURED]
            : SECURED,
      responses: responses(OpenApiText.routeOk)
    })
  }
}

/** Adds the Demo back office API; it reads no credential. */
function addDemo(paths: OpenApiPaths): void {
  // Fixed table of the Demo routes.
  for (const route of DEMO_ADMIN_ROUTES) {
    paths.add([...DEMO_ADMIN_MOUNT, ...route.pattern], route.method, {
      operationId: OpenApiText.demoOperation(route.method, route.pattern.join('/')),
      summary: route.summary,
      tags: [OpenApiTag.demo],
      security: [],
      responses: responses(OpenApiText.demoOk, undefined, DEMO_FAILURE)
    })
  }
}

/** A header component with a string value. */
function header(description: string): INode {
  return { description, schema: { type: 'string' } }
}

/** Shared components: the credential, the three headers, the error body and the failure response. */
function components(demo: boolean): INode {
  return {
    securitySchemes: {
      [OPENAPI_SECURITY]: {
        type: 'apiKey',
        in: 'header',
        name: OpenApiHeader.authorization,
        description: OpenApiText.security
      }
    },
    headers: {
      [OpenApiHeader.requestId]: header(OpenApiText.requestId),
      [OpenApiHeader.errorCode]: header(OpenApiText.errorCode),
      [OpenApiHeader.errorMessage]: header(OpenApiText.errorMessage)
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['source', 'code', 'message'],
            properties: {
              source: { const: ERROR_SOURCE, description: OpenApiText.errorSource },
              code: { type: 'string' },
              message: { type: 'string' }
            }
          }
        }
      },
      ...(demo
        ? {
            [DEMO_ERROR]: {
              type: 'object',
              required: ['code', 'message'],
              properties: { code: { type: 'string' }, message: { type: 'string' } }
            }
          }
        : {})
    },
    responses: {
      [FAILURE]: {
        description: OpenApiText.failure,
        headers: failureHeaders(),
        content: { [OPENAPI_JSON]: { schema: ref('schemas', 'Error') } }
      },
      ...(demo
        ? {
            [DEMO_FAILURE]: {
              description: OpenApiText.demoFailure,
              headers: failureHeaders(),
              content: { [OPENAPI_JSON]: { schema: ref('schemas', DEMO_ERROR) } }
            }
          }
        : {})
    }
  }
}

/** The OpenAPI document of a service described by `source`. */
export function buildOpenApi(source: IOpenApiSource): INode {
  /** Paths of the document. */
  const paths = new OpenApiPaths()
  addCommands(paths, source.commands)
  addRoutes(paths, source.routes)
  if (source.demo) addDemo(paths)
  return {
    openapi: OPENAPI_VERSION,
    info: {
      title: OpenApiText.title,
      version: source.version,
      description: OpenApiText.description
    },
    paths: paths.toJSON(),
    components: components(source.demo)
  }
}
