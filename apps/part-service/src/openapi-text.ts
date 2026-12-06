/**
 * Fixed names and texts of the OpenAPI document served at `GET /openapi.json`. Clients and
 * generated SDKs read these names, so they stay stable; `OpenApiBuilder` is the only reader.
 */

/** Path segment of the document route (`/openapi.json`). */
export const OPENAPI_PATH = 'openapi.json'

/** OpenAPI version the document declares. */
export const OPENAPI_VERSION = '3.1.0'

/** Name of the security scheme operations refer to. */
export const OPENAPI_SECURITY = 'tsAuthorization'

/** Media type of JSON bodies. */
export const OPENAPI_JSON = 'application/json'

/** Header names as the document spells them; HTTP itself ignores the case. */
export const OpenApiHeader = {
  /** Credential header of the security scheme. */
  authorization: 'TS-Authorization',
  /** Id of the request, on every answer. */
  requestId: 'TS-Request-Id',
  /** Code of a failure. */
  errorCode: 'TS-Error-Code',
  /** English fallback text of a failure. */
  errorMessage: 'TS-Error-Message'
} as const

/** Tags that group operations in a viewer. */
export const OpenApiTag = {
  /** Listing of the commands a caller may call on an exit. */
  commands: 'commands',
  /** Byte and delivery routes. */
  routes: 'routes',
  /** Demo back office API of a dev service. */
  demo: 'demo'
} as const

/** Texts of the document. */
export const OpenApiText = {
  /** Document title. */
  title: 'Tianshu service API',
  /** Document description. */
  description:
    'HTTP interface of the Tianshu platform service. Commands are POST requests on three exits: ' +
    'the service (`/cmd/<name>`), a tenant (`/t/{tenant}/cmd/<name>`) and a workspace ' +
    '(`/t/{tenant}/w/{workspace}/cmd/<name>`). Byte routes carry files and build output. A ' +
    'failure answers `{ error: { source, code, message } }` and repeats the code in ' +
    '`TS-Error-Code`; `TS-Error-Message` is English fallback text for a code the client has no ' +
    'text for. Every answer carries `TS-Request-Id`.',
  /** Description of the security scheme. */
  security:
    'Credential of the caller: `Session <id>`, `Bearer <token>` or `AppClient <secret>`. ' +
    'The standard `Authorization` header is not read.',
  /** Description of `TS-Request-Id`. */
  requestId:
    'Id of the request. The caller may send its own (8 to 64 letters, digits, `.`, `_`, `-`); ' +
    'otherwise the service makes one.',
  /** Description of `TS-Error-Code`. */
  errorCode: 'Code of the failure, equal to `error.code` of the body. Match it to show own text.',
  /** Description of `TS-Error-Message`. */
  errorMessage:
    'English text of the failure for a client without text for the code. Printable ASCII is ' +
    'sent as is; `%` and every other character are percent-encoded UTF-8.',
  /** Description of the failure response. */
  failure: 'The request was refused. The body and the headers name the code.',
  /** Description of a Demo failure response. */
  demoFailure: 'The Demo request was refused. The body holds a bare `code` and `message`.',
  /** Description of a successful command answer. */
  commandOk: 'The command ran; `output` holds its result.',
  /** Description of a successful byte route answer. */
  routeOk: 'The route answered.',
  /** Description of a successful Demo answer. */
  demoOk: 'Sample data.',
  /** Summary of a command listing. */
  listing: 'List the commands the caller may call on this exit',
  /** Description of the `tenant` path parameter. */
  tenant: 'Tenant id.',
  /** Description of the `workspace` path parameter. */
  workspace: 'Workspace id.',
  /** Description of any other path parameter, by name. */
  parameter: (name: string): string => `The ${name} of the path.`,
  /** Description of the error domain field. */
  errorSource: 'Error domain of the service.',
  /** Operation id of a command on an exit other than the first it is listed on. */
  exitOperation: (name: string, level: string): string => `${name}@${level}`,
  /** Operation id of a command listing. */
  listingOperation: (level: string): string => `commands.listing@${level}`,
  /** Operation id of a Demo route. */
  demoOperation: (method: string, path: string): string => `demo ${method} ${path}`
} as const
