/** The command table, its catalog view, HTTP exits and MCP tool mapping. */
import { toCatalogSchema } from '../schema.ts'
import type { IJsonSchema } from '../types.ts'
import { assetCommands } from './asset.ts'
import { blueprintCommands } from './blueprint.ts'
import { draftCommands } from './draft.ts'
import { identityCommands } from './identity.ts'
import { materialCommands } from './material.ts'
import { listCommands, otherCommands } from './misc.ts'
import { orgProjectCommands, orgTenantCommands } from './org.ts'
import { releaseCommands } from './release.ts'
import type {
  CommandIdempotency,
  CommandKind,
  CommandLevel,
  ICommandDefinition,
  ICommandRequirement
} from './schema.ts'
import type { ICommandInput, ICommandName, ICommandOutput } from './types.ts'

/** Every command in contract table order; the group spreads follow the table. */
export const Commands: {
  readonly [N in ICommandName]: ICommandDefinition<ICommandInput<N>, ICommandOutput<N>>
} = Object.freeze({
  ...identityCommands,
  ...orgTenantCommands,
  ...listCommands,
  ...orgProjectCommands,
  ...materialCommands,
  ...blueprintCommands,
  ...draftCommands,
  ...releaseCommands,
  ...assetCommands,
  ...otherCommands
})

/** One catalog entry: the definition fields plus the route and the JSON Schemas (with `x-secret`). */
export type ICommandCatalogEntry = {
  readonly name: ICommandName
  readonly title: string
  readonly description: string
  readonly kind: CommandKind
  readonly level: CommandLevel
  readonly requires: ICommandRequirement
  readonly agent: boolean
  readonly fieldRequires?: Readonly<Record<string, ICommandRequirement>>
  readonly idempotency: CommandIdempotency
  readonly route: string
  readonly devOnly?: true
  readonly input: IJsonSchema
  readonly output: IJsonSchema
  readonly invalidates?: readonly ICommandName[]
}

/** MCP tool description of one command. */
export type ICommandTool = {
  readonly name: string
  readonly title: string
  readonly description: string
  readonly inputSchema: IJsonSchema
  readonly outputSchema: IJsonSchema
  readonly annotations: { readonly readOnlyHint: boolean; readonly idempotentHint: boolean }
}

/** Route templates per level. */
const ROUTE_PREFIX: Readonly<Record<CommandLevel, string>> = {
  service: 'POST /cmd/',
  tenant: 'POST /t/:tenant/cmd/',
  workspace: 'POST /t/:tenant/w/:workspace/cmd/',
  project: 'POST /t/:tenant/w/:workspace/cmd/'
}

/** HTTP exit of a command by level; `undefined` for CLI-only commands. */
export function commandRoute(definition: ICommandDefinition): string | undefined {
  if (definition.cliOnly === true) return undefined
  return `${ROUTE_PREFIX[definition.level]}${definition.name}`
}

/** Every exit of a command: the three levels for `everyLevel` commands, else its single route. */
export function commandRoutes(definition: ICommandDefinition): readonly string[] {
  if (definition.everyLevel === true)
    return [ROUTE_PREFIX.service, ROUTE_PREFIX.tenant, ROUTE_PREFIX.workspace].map(
      (prefix) => `${prefix}${definition.name}`
    )
  /** Single route, when the command has one. */
  const route = commandRoute(definition)
  return route === undefined ? [] : [route]
}

/** Catalog entry of one definition. */
function entryOf(definition: ICommandDefinition): ICommandCatalogEntry {
  return {
    name: definition.name,
    title: definition.title,
    description: definition.description,
    kind: definition.kind,
    level: definition.level,
    requires: definition.requires,
    agent: definition.agent,
    ...(definition.fieldRequires === undefined ? {} : { fieldRequires: definition.fieldRequires }),
    idempotency: definition.idempotency,
    route: commandRoute(definition) as string,
    ...(definition.devOnly === undefined ? {} : { devOnly: definition.devOnly }),
    input: toCatalogSchema(definition.input),
    output: toCatalogSchema(definition.output),
    ...(definition.invalidates === undefined ? {} : { invalidates: definition.invalidates })
  }
}

/**
 * Catalog entries in command order. CLI-only commands are never listed; development-only commands
 * only with `dev: true`. Linear in the command count.
 */
export function commandCatalog(options?: {
  readonly dev?: boolean
}): readonly ICommandCatalogEntry[] {
  /** Entries in order. */
  const entries: ICommandCatalogEntry[] = []
  for (const definition of Object.values(Commands) as ICommandDefinition[]) {
    if (definition.cliOnly === true) continue
    if (definition.devOnly === true && options?.dev !== true) continue
    entries.push(entryOf(definition))
  }
  return entries
}

/** MCP tool name of a command name: dots become underscores. */
function toolNameOf(name: string): string {
  return name.replace(/\./g, '_')
}

/** Command names by tool name; built once over the fixed command table. */
const BY_TOOL: ReadonlyMap<string, ICommandName> = new Map(
  (Object.keys(Commands) as ICommandName[]).map((name) => [toolNameOf(name), name])
)

/** MCP tool description of a command; annotations derive from kind and idempotency. */
export function commandTool(definition: ICommandDefinition): ICommandTool {
  return {
    name: toolNameOf(definition.name),
    title: definition.title,
    description: definition.description,
    inputSchema: toCatalogSchema(definition.input),
    outputSchema: toCatalogSchema(definition.output),
    annotations: {
      readOnlyHint: definition.kind === 'read',
      idempotentHint: definition.kind === 'read' || definition.idempotency === 'key'
    }
  }
}

/** Command name of an MCP tool name, or `undefined`. */
export function commandNameOfTool(toolName: string): ICommandName | undefined {
  return BY_TOOL.get(toolName)
}
