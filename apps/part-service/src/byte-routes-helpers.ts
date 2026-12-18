/** Shared HTTP payload parsers and JSON response builders for `ProjectBytes` and `GovernanceRoutes`. */
import { isPlatformId } from '@migaia/part-contract'
import type { IByteContext } from './command-http.ts'
import { CatalogFailure, Code } from './failure.ts'
import type { IPresetShadcnConfig, IPresetTailwindConfig } from './presets/index.ts'
import { pluginChoiceProblem } from './presets/plugin-choices.ts'
import type { IProjectRef } from './project-core.ts'
import type { ITreeChangeInput } from './project-tree/index.ts'
import { ByteHeader, ENVIRONMENTS, OrgText, type IEnvironment } from './text.ts'
import { LIMITS, Time } from './service-rules.ts'

/** Valid shadcn base libraries accepted by preset creation. */
const SHADCN_BASES = ['radix', 'base', 'aria'] as const

/** Maximum caller-specified build timeout in milliseconds. */
const MAX_BUILD_TIMEOUT_MS = LIMITS.build.longest * Time.minute

/** Parsed body of `PUT .../tree`. */
export type IParsedTreePush = {
  readonly base: number
  readonly changes: readonly ITreeChangeInput[]
  readonly deletes: readonly string[]
}

/** Parsed target payload of `POST .../copy`. */
export type IParsedCopyTarget = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly title: string
  readonly description?: string
}

/** Parsed optional fields of `POST .../builds`. */
export type IParsedBuildBody = {
  readonly rev?: number
  readonly timeoutMs?: number
  readonly allowedHosts?: readonly string[]
}

/** Parsed fields of `POST /t/:t/presets` or `preset.create`. */
export type IParsedPresetInput = {
  readonly id: string
  readonly name: string
  readonly shadcn: IPresetShadcnConfig
  readonly tailwind: IPresetTailwindConfig
  readonly components: readonly string[]
  readonly defaultPlugins: readonly string[]
}

/** Project of a byte route. */
export function refOf(context: IByteContext): IProjectRef {
  return {
    tenant: context.params.tenant as string,
    workspace: context.params.workspace as string,
    project: context.params.project as string
  }
}

/** `{ ok: true, … }` JSON response. */
export function ok(extra: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ ok: true, ...extra }), {
    headers: { 'content-type': ByteHeader.json }
  })
}

/** True for a plain non-array object. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Builds a `422 COMMAND_INPUT_INVALID` failure with one field issue. */
export function inputIssue(path: string, message: string): CatalogFailure {
  return new CatalogFailure(Code.commandInputInvalid, { extra: { issues: [{ path, message }] } })
}

/** Serializes any value as a JSON HTTP response. */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': ByteHeader.json }
  })
}

/** Parses one JSON object request body, optionally accepting an empty body as `{}`. */
export async function readJsonObject(
  request: Request,
  allowEmpty = false
): Promise<Record<string, unknown>> {
  /** Raw UTF-8 text body. */
  const text = await request.text()
  if (text.trim() === '') {
    if (allowEmpty) return {}
    throw new CatalogFailure(Code.requestInvalid, { status: 400 })
  }
  /** Parsed JSON value. */
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new CatalogFailure(Code.requestInvalid, { status: 400, cause: error })
  }
  if (!isPlainObject(parsed)) throw new CatalogFailure(Code.requestInvalid, { status: 400 })
  return parsed
}

/** Unwraps `{ input: { ... } }` envelopes on console command aliases while accepting flat bodies. */
export function unwrapCommandPayload(body: Record<string, unknown>): Record<string, unknown> {
  return isPlainObject(body.input) ? body.input : body
}

/** Parses an optional `?since=<non-negative integer>` query parameter. */
export function parseSinceParam(url: string): number | undefined {
  /** Raw query value. */
  const raw = new URL(url).searchParams.get('since')
  if (raw === null || raw === '') return undefined
  if (!/^\d+$/.test(raw)) throw new CatalogFailure(Code.requestInvalid, { status: 400 })
  /** Parsed integer revision. */
  const value = Number(raw)
  if (!Number.isSafeInteger(value)) throw new CatalogFailure(Code.requestInvalid, { status: 400 })
  return value
}

/** Validates and decodes a `PUT .../tree` JSON body. */
export function parseTreePushBody(body: Record<string, unknown>): IParsedTreePush {
  if (typeof body.base !== 'number' || !Number.isSafeInteger(body.base) || body.base < 0)
    throw inputIssue('base', 'base must be a non-negative integer')
  if (body.changes !== undefined && !Array.isArray(body.changes))
    throw inputIssue('changes', 'changes must be an array')
  if (body.deletes !== undefined && !Array.isArray(body.deletes))
    throw inputIssue('deletes', 'deletes must be an array')
  /** UTF-8 text encoder for inline `content` changes. */
  const encoder = new TextEncoder()
  /** Decoded file changes. */
  const changes: ITreeChangeInput[] = []
  for (const item of (body.changes ?? []) as unknown[]) {
    if (!isPlainObject(item) || typeof item.path !== 'string')
      throw inputIssue('changes', 'each change requires a string path')
    if (item.hash !== undefined && typeof item.hash !== 'string')
      throw inputIssue('changes.hash', 'hash must be a string')
    /** Raw file bytes decoded from base64 or UTF-8 text. */
    let bytes: Uint8Array
    if (typeof item.bytesBase64 === 'string') {
      bytes = new Uint8Array(Buffer.from(item.bytesBase64, 'base64'))
    } else if (typeof item.content === 'string') {
      bytes = encoder.encode(item.content)
    } else {
      throw inputIssue('changes', 'each change requires bytesBase64 or content')
    }
    changes.push({
      path: item.path,
      bytes,
      ...(item.hash === undefined ? {} : { hash: item.hash })
    })
  }
  /** Validated deleted paths. */
  const deletes: string[] = []
  for (const entry of (body.deletes ?? []) as unknown[]) {
    if (typeof entry !== 'string') throw inputIssue('deletes', 'each delete path must be a string')
    deletes.push(entry)
  }
  return { base: body.base, changes, deletes }
}

/** Validates and normalizes the target fields of `POST .../copy`. */
export function parseCopyBody(
  body: Record<string, unknown>,
  source: IProjectRef
): IParsedCopyTarget {
  /** Target project id from `targetProjectId`, `project`, `name`, or `id`. */
  const project =
    typeof body.targetProjectId === 'string'
      ? body.targetProjectId
      : typeof body.project === 'string'
        ? body.project
        : typeof body.name === 'string'
          ? body.name
          : typeof body.id === 'string'
            ? body.id
            : undefined
  if (project === undefined || !isPlatformId(project))
    throw inputIssue('project', 'target project id is required and must be a valid platform id')
  /** Target tenant (`targetTenantId` or `tenant`, defaulting to source tenant). */
  const rawTenant = body.targetTenantId ?? body.tenant
  const tenant = rawTenant === undefined ? source.tenant : rawTenant
  if (typeof tenant !== 'string' || !isPlatformId(tenant))
    throw inputIssue('tenant', 'target tenant must be a valid platform id')
  /** Target workspace (`targetWorkspaceId` or `workspace`, defaulting to source workspace). */
  const rawWorkspace = body.targetWorkspaceId ?? body.workspace
  const workspace = rawWorkspace === undefined ? source.workspace : rawWorkspace
  if (typeof workspace !== 'string' || !isPlatformId(workspace))
    throw inputIssue('workspace', 'target workspace must be a valid platform id')
  /** Display title (defaults to target project id). */
  const title =
    typeof body.title === 'string' && body.title.trim() !== '' ? body.title.trim() : project
  if (body.description !== undefined && typeof body.description !== 'string')
    throw inputIssue('description', 'description must be a string')
  return {
    tenant,
    workspace,
    project,
    title,
    ...(body.description === undefined ? {} : { description: body.description })
  }
}

/** Validates optional options of `POST .../builds`. */
export function parseBuildBody(body: Record<string, unknown>): IParsedBuildBody {
  /** Optional explicit tree revision. */
  let rev: number | undefined
  if (body.rev !== undefined) {
    if (typeof body.rev !== 'number' || !Number.isSafeInteger(body.rev) || body.rev < 0)
      throw inputIssue('rev', 'rev must be a non-negative integer')
    rev = body.rev
  }
  /** Optional bounded timeout ceiling. */
  let timeoutMs: number | undefined
  if (body.timeoutMs !== undefined) {
    if (
      typeof body.timeoutMs !== 'number' ||
      !Number.isSafeInteger(body.timeoutMs) ||
      body.timeoutMs < 1 ||
      body.timeoutMs > MAX_BUILD_TIMEOUT_MS
    )
      throw inputIssue('timeoutMs', 'timeoutMs must be between 1 and 600000')
    timeoutMs = body.timeoutMs
  }
  /** Optional host allowlist. */
  let allowedHosts: readonly string[] | undefined
  if (body.allowedHosts !== undefined) {
    allowedHosts = parseStringArray(body.allowedHosts, 'allowedHosts')
  }
  return {
    ...(rev === undefined ? {} : { rev }),
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
    ...(allowedHosts === undefined ? {} : { allowedHosts })
  }
}

/** Validates one environment name against `ENVIRONMENTS`. */
export function parseEnvName(raw: unknown, path: string): IEnvironment {
  if (typeof raw !== 'string' || !ENVIRONMENTS.includes(raw as IEnvironment))
    throw inputIssue(path, 'environment must be dev, staging, or prod')
  return raw as IEnvironment
}

/** Validates a plain string-to-string record. */
export function parseStringRecord(value: unknown, path: string): Readonly<Record<string, string>> {
  if (value === undefined) return {}
  if (!isPlainObject(value)) throw inputIssue(path, `${path} must be an object`)
  /** Validated record copy. */
  const out: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') throw inputIssue(`${path}.${key}`, 'value must be a string')
    out[key] = entry
  }
  return out
}

/** Validates an array of strings. */
export function parseStringArray(value: unknown, path: string): readonly string[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw inputIssue(path, `${path} must be an array`)
  /** Validated array copy. */
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') throw inputIssue(path, `${path} entries must be strings`)
    out.push(item)
  }
  return out
}

/** Validates and normalizes REST or console-command preset creation payloads. */
export function parsePresetBody(body: Record<string, unknown>): IParsedPresetInput {
  if (typeof body.id !== 'string' || !isPlatformId(body.id))
    throw inputIssue('id', 'preset id must be a valid platform id')
  if (typeof body.name !== 'string' || body.name.trim() === '')
    throw inputIssue('name', 'preset name is required')
  /** Optional nested shadcn object. */
  const rawShadcn = body.shadcn === undefined ? {} : body.shadcn
  if (!isPlainObject(rawShadcn)) throw inputIssue('shadcn', 'shadcn must be an object')
  /** Resolved shadcn base library. */
  const rawBase = rawShadcn.base ?? body.base ?? 'radix'
  if (typeof rawBase !== 'string' || !(SHADCN_BASES as readonly string[]).includes(rawBase))
    throw inputIssue('shadcn.base', 'base must be radix, base, or aria')
  /** Resolved shadcn style. */
  const style = rawShadcn.style ?? body.style ?? 'radix-nova'
  if (typeof style !== 'string' || style.trim() === '')
    throw inputIssue('shadcn.style', 'style must be a non-empty string')
  /** Resolved base color. */
  const baseColor = rawShadcn.baseColor ?? body.baseColor ?? 'zinc'
  if (typeof baseColor !== 'string' || baseColor.trim() === '')
    throw inputIssue('shadcn.baseColor', 'baseColor must be a non-empty string')
  /** Resolved icon library. */
  const iconLibrary = rawShadcn.iconLibrary ?? body.iconLibrary ?? 'lucide'
  if (typeof iconLibrary !== 'string' || iconLibrary.trim() === '')
    throw inputIssue('shadcn.iconLibrary', 'iconLibrary must be a non-empty string')
  /** Resolved radius token. */
  const radius = rawShadcn.radius ?? body.radius ?? '0.5rem'
  if (typeof radius !== 'string' || radius.trim() === '')
    throw inputIssue('shadcn.radius', 'radius must be a non-empty string')
  /** Optional nested tailwind object. */
  const rawTailwind = body.tailwind === undefined ? {} : body.tailwind
  if (!isPlainObject(rawTailwind)) throw inputIssue('tailwind', 'tailwind must be an object')
  /** Validated tailwind configuration. */
  const tailwind: IPresetTailwindConfig = {
    lightVars: parseStringRecord(rawTailwind.lightVars ?? body.lightVars, 'tailwind.lightVars'),
    darkVars: parseStringRecord(rawTailwind.darkVars ?? body.darkVars, 'tailwind.darkVars'),
    ...(rawTailwind.themeTokens === undefined
      ? {}
      : { themeTokens: parseStringRecord(rawTailwind.themeTokens, 'tailwind.themeTokens') }),
    ...(rawTailwind.plugins === undefined
      ? {}
      : { plugins: parseStringArray(rawTailwind.plugins, 'tailwind.plugins') })
  }
  /** Validated shadcn configuration. */
  const shadcn: IPresetShadcnConfig = {
    style,
    base: rawBase as 'radix' | 'base' | 'aria',
    baseColor,
    iconLibrary,
    radius,
    ...(typeof rawShadcn.font === 'string' ? { font: rawShadcn.font } : {}),
    ...(typeof rawShadcn.menuColor === 'string' ? { menuColor: rawShadcn.menuColor } : {}),
    ...(typeof rawShadcn.menuAccent === 'string' ? { menuAccent: rawShadcn.menuAccent } : {}),
    ...(typeof rawShadcn.rtl === 'boolean' ? { rtl: rawShadcn.rtl } : {})
  }
  return {
    id: body.id,
    name: body.name.trim(),
    shadcn,
    tailwind,
    components: parseStringArray(body.components, 'components'),
    defaultPlugins: parsePluginIds(body.defaultPlugins)
  }
}

/** Default plugins of a preset body; each must be a plugin id, as projects write them into source. */
function parsePluginIds(value: unknown): readonly string[] {
  /** Listed plugins. */
  const plugins = parseStringArray(value, 'defaultPlugins')
  for (const id of plugins)
    if (!isPlatformId(id)) throw inputIssue('defaultPlugins', OrgText.presetPluginInvalid)
  /** Reason the platform cannot enable them together. */
  const problem = pluginChoiceProblem(plugins)
  if (problem !== undefined) throw inputIssue('defaultPlugins', problem)
  return plugins
}

/** Fields of a preset an edit may send; the rest stay as saved. */
const PRESET_EDIT_FIELDS = ['name', 'shadcn', 'tailwind', 'components', 'defaultPlugins'] as const

/**
 * Validates a preset edit: `id` names the preset and each field sent is checked as in
 * `parsePresetBody`. Only the fields sent are returned, so an edit of the name keeps the colors.
 */
export function parsePresetEdit(body: Record<string, unknown>): {
  readonly id: string
  readonly patch: Partial<Omit<IParsedPresetInput, 'id'>>
} {
  /** Body with a stand-in name when the edit leaves the name alone. */
  const parsed = parsePresetBody({ ...body, name: body.name ?? body.id })
  return {
    id: parsed.id,
    patch: Object.fromEntries(
      PRESET_EDIT_FIELDS.filter((field) => body[field] !== undefined).map((field) => [
        field,
        parsed[field]
      ])
    )
  }
}
