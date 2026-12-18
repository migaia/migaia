/**
 * Canonical error and diagnostic text factories for the framework host toolchain (`part.host`):
 * scanner, static reader, graph builder, contract checker, config rewriter, and code generator.
 */

/**
 * File name of a project's config (`defineProjectConfig`): the scanner reads plugins, libraries and
 * the router engine from it and the `set-project-config` edit rewrites it.
 */
export const PROJECT_CONFIG_FILE = 'part.config.ts'

/**
 * Rule details of `STREAM_OP_INVALID`, appended to `hostErrorText.streamOpInvalid`. Agents read
 * them to fix a resource's `streams` entry or a page that misuses a stream.
 */
export const streamRuleText = {
  /** The `streams` key has no matching entry in `operations`. */
  notOperation: 'is not declared in operations',
  /** The operation is listed in `reads` as well as `streams`. */
  alsoRead: 'cannot also be listed in reads',
  /** `append` keeps every event unless bounded. */
  appendUnbounded: 'with fold "append" needs a positive integer maxItems',
  /** `fold` names something the resource module does not export as a value. */
  foldMissing(fold: string): string {
    return `names fold "${fold}", which the resource module does not export`
  },
  /** `transport` is neither `sse` nor `websocket`. */
  transportUnknown(transport: string): string {
    return `names transport "${transport}"; use "sse" or "websocket"`
  },
  /** A WebSocket-only field (`protocols`, `send`) is set on an SSE stream. */
  websocketOnly(field: string): string {
    return `sets ${field}, which only a websocket stream accepts`
  },
  /** `events` is set on a WebSocket stream, whose messages have no event type. */
  eventsOnWebSocket: 'sets events, which a websocket stream does not accept',
  /** `protocols` is not a list of strings. */
  protocolsNotStrings: 'needs protocols as a list of strings',
  /** A tag or invalidation map, or a page step, treats the stream as a read or write. */
  usedIn(field: string): string {
    return `cannot be used in ${field}`
  }
} as const

/**
 * Rule details of `AGENT_EVENT_INVALID`, appended to `hostErrorText.agentEventInvalid`. Agents read
 * them to fix a node's `agent` declaration.
 */
export const agentRuleText = {
  /** `events` is missing, empty or holds a non-string. */
  eventsList: 'needs agent.events as a non-empty list of distinct event names',
  /** A declared event has no steps on the node. */
  eventNotHandled(event: string): string {
    return `declares agent event "${event}", which has no steps in on`
  },
  /** `describe` has the wrong shape. */
  describeShape: 'needs agent.describe as text or { "$t": "ns:key" }'
} as const

/**
 * Rule details of `PART_MIGRATION_INVALID`, appended to `hostErrorText.partMigrationInvalid`. Part
 * authors and agents read them to fix a part's `major` or `migrations`.
 */
export const partMigrationRuleText = {
  /** `major` is not a positive integer. */
  major: 'needs major as a positive integer',
  /** `migrations` is not a list of `{ from, ops }` steps. */
  steps: 'needs migrations as a list of { from, ops } steps',
  /** A step for an older major is missing. */
  missingStep(from: number): string {
    return `has no migrations step from major ${from}`
  },
  /** A step `from` is repeated or not an older major. */
  extraStep(from: unknown): string {
    return `has a migrations step from ${JSON.stringify(from)}, which is repeated or not an older major`
  },
  /** An operation is unknown or has fields of the wrong type. */
  op(from: number, index: number): string {
    return `has an unknown or malformed operation ${index} in the step from major ${from}`
  }
} as const

/**
 * Rule details of `FLOW_INVALID`, appended to `hostErrorText.flowInvalid`. Flow authors and agents
 * read them to fix a `defineFlow` definition.
 */
export const flowRuleText = {
  /** `steps` is empty or not an object. */
  steps: 'needs steps as a non-empty object of named steps',
  /** `start` does not name a step. */
  start(start: unknown): string {
    return `starts at ${JSON.stringify(start)}, which is not a step`
  },
  /** A step is not an object of `features` and `next`. */
  step(step: string): string {
    return `has step "${step}" that is not an object of features and next`
  },
  /** A step name is not kebab-case. */
  stepName(step: string): string {
    return `has step "${step}", whose name is not kebab-case`
  },
  /** A step's `next` is not a list of `{ to, when? }` transitions. */
  next(step: string): string {
    return `has step "${step}" whose next is not a list of { to, when? } transitions`
  },
  /** A transition target does not name a step. */
  target(step: string, to: unknown): string {
    return `has step "${step}" moving to ${JSON.stringify(to)}, which is not a step`
  },
  /** A transition condition does not name a derive. */
  when(step: string, when: unknown): string {
    return `has step "${step}" with condition ${JSON.stringify(when)}, which is not a derive`
  },
  /** A step's `features` are not distinct strings. */
  features(step: string, feature: unknown): string {
    return `has step "${step}" whose features are not distinct strings (at ${JSON.stringify(feature)})`
  }
} as const

/**
 * Reasons `set-resource-request` refuses a request; each is the detail of an `EDIT_INVALID_COMMAND`
 * the editor shows next to its request form.
 */
export const resourceRequestText = {
  /** Operation name that is not a plain identifier. */
  opInvalid: (op: string): string =>
    `operation "${op}" must start with a lowercase letter and use letters and digits`,
  /** Method outside the supported list. */
  methodInvalid: (method: string, methods: readonly string[]): string =>
    `method "${method}" must be one of: ${methods.join(', ')}`,
  /** Address that is not a plain path or http(s) address. */
  pathInvalid: (path: string): string =>
    `address "${path}" must start with / or http(s):// and hold no spaces, quotes or \${`,
  /** Parameter that is not a plain identifier. */
  paramInvalid: (param: string): string => `parameter "${param}" must be a plain name`,
  /** A read that would need parameters. */
  readParams: (op: string): string =>
    `read "${op}" takes no parameters; make it a write or remove its parameters`,
  /** Operation whose function was written by hand. */
  handWritten: (op: string): string =>
    `operation "${op}" is written by hand; change it in its code`,
  /** Generated function name already exported by other code. */
  nameTaken: (name: string): string => `the module already exports "${name}"`
} as const

/** How a dispatch step is named in its problems: by its action type, or plainly without one. */
function dispatchLabel(type: string | undefined): string {
  return type === undefined || type === '' ? 'dispatch' : `dispatch "${type}"`
}

/** Canonical error and diagnostic text factories owned by `part.host`. */
export const hostErrorText = {
  /** Contract check message for part `partId` whose `major`/`migrations` break rule `detail`. */
  partMigrationInvalid(partId: string, detail: string): string {
    return `part "${partId}" ${detail}`
  },
  /** Contract check message for node `nodeId` written for an older major of `partId`. */
  partMajorOutdated(nodeId: string, partId: string, major: number, current: number): string {
    return `node "${nodeId}" uses part "${partId}" at major ${major}, but the part is at major ${current}; run partom migrate --write`
  },
  /** Contract check message for node `nodeId` naming major `major` that `partId` does not have. */
  partMajorUnknown(nodeId: string, partId: string, major: unknown, current: number): string {
    return `node "${nodeId}" names major ${JSON.stringify(major)} of part "${partId}", which is at major ${current}`
  },
  /** Contract check message for hook `hookId` whose `major` or `migrations` are invalid. */
  hookMigrationInvalid(hookId: string, detail: string): string {
    return `hook "${hookId}" ${detail}`
  },
  /** Contract check message for hook entry `as` of node `nodeId` behind its hook's major. */
  hookMajorOutdated(nodeId: string, as: string, hookId: string, major: number, current: number) {
    return `hook entry "${as}" of node "${nodeId}" uses hook "${hookId}" at major ${major}, but the hook is at major ${current}; run partom migrate --write`
  },
  /** Contract check message for hook entry `as` of node `nodeId` naming a major its hook lacks. */
  hookMajorUnknown(nodeId: string, as: string, hookId: string, major: unknown, current: number) {
    return `hook entry "${as}" of node "${nodeId}" names major ${JSON.stringify(major)} of hook "${hookId}", which is at major ${current}`
  },
  /** Thrown by `partom migrate` when `count` migrated nodes fail the contract check. */
  partMigrationFailed(count: number): string {
    return `${count} migrated node(s) fail the contract check; nothing was written`
  },
  /** Contract check message for flow `flowId` whose definition breaks rule `detail`. */
  flowInvalid(flowId: string, detail: string): string {
    return `flow "${flowId}" ${detail}`
  },
  /** Contract check message for effect `effectId` declaring Feature `feature` no plugin provides. */
  featureNotProvided(effectId: string, feature: string): string {
    return `effect "${effectId}" declares feature "${feature}", which no enabled plugin provides`
  },
  /** Thrown by `ejectProject` when output directory `dir` exists and is not empty. */
  ejectOutNotEmpty(dir: string): string {
    return `eject output directory is not empty: ${dir}`
  },
  /** Thrown by `ejectProject` for kept files importing outside the output (`file -> import`). */
  ejectImportOutside(imports: readonly string[]): string {
    return `ejected files import paths outside the output directory: ${imports.join(', ')}`
  },
  /** Thrown by `ejectProject` when the versions of packages `names` cannot be found. */
  ejectDependencyUnresolved(names: readonly string[]): string {
    return `cannot find the installed version of: ${names.join(', ')}`
  },
  /** Thrown by `ejectProject` when generated modules `files` differ from the original project's. */
  ejectOutputDiverged(files: readonly string[]): string {
    return `ejected generated modules differ from the original project: ${files.join(', ')}`
  },
  /** Thrown by the project scan when the project tsconfig at `file` is not valid JSON. */
  projectTsconfigInvalid(file: string): string {
    return `project tsconfig is not valid JSON, so its path aliases cannot be read: ${file}`
  },
  /** Contract check message for node `nodeId` whose `agent` declaration breaks rule `detail`. */
  agentEventInvalid(nodeId: string, detail: string): string {
    return `node "${nodeId}" ${detail}`
  },
  /**
   * Thrown when form metadata (`field`, `$field`, `$form`, `submitForm`) on `nodeId` cannot reach a
   * form scope.
   */
  formScopeMissing(nodeId: string, detail: string): string {
    return `node "${nodeId}": ${detail}`
  },
  /** Thrown when oxc-parser reports a syntax error in a unit or config file. */
  parseFailed(file: string, detail: string): string {
    return `${file}: parse error: ${detail}`
  },
  /** Thrown when a unit default export config is not a plain JSON-compatible literal. */
  configNotLiteral(file: string): string {
    return `${file}: default export config must be a plain literal; edit this config in the IDE`
  },
  /** Thrown when a unit module's default export does not call its required `defineXXX(...)` factory. */
  invalidDefaultExport(relPath: string, expectedCallee: string): string {
    return `${relPath}: default export must be ${expectedCallee}(...)`
  },
  /** Thrown when a unit file or part folder name is not a lowercase kebab-case id. */
  invalidUnitId(file: string): string {
    return `${file}: unit file names must be lowercase kebab-case ids (a-z, 0-9, -)`
  },
  /** Reported when a unit config references a named material export missing from the module. */
  materialMissing(path: string, role: string, name: string): string {
    return `${path}: config names ${role} "${name}" but the module does not export it`
  },
  /** Reported when a node sets a prop or bind its part does not declare. */
  nodePropUnknown(nodeId: string, partId: string, prop: string): string {
    return `node "${nodeId}" sets "${prop}", which part "${partId}" does not declare`
  },
  /** Reported when a part preview names an ancestor that resolves to no part. */
  previewParentUnknown(partId: string, parent: string): string {
    return `part "${partId}" previews inside "${parent}", which is not a part`
  },
  /** Reported when a `{ $prop }` reference names a prop its fragment does not declare. */
  fragmentPropUnknown(fragmentId: string, nodeId: string, prop: string): string {
    return `fragment "${fragmentId}" node "${nodeId}" references prop "${prop}", which the fragment does not declare`
  },
  /** Reported when a recursive fragment declares props its shared wrapper can never pass. */
  recursiveFragmentProps(fragmentId: string): string {
    return `recursive fragment "${fragmentId}" declares props, but recursion passes no host props; read item data with $item instead`
  },
  /** Reported when a fragment references itself without a `template` or `when` data guard. */
  infiniteFragmentRecursion(fragmentId: string, cycle: readonly string[]): string {
    return `fragment "${fragmentId}" recurses without a template or when guard (${cycle.join(' -> ')})`
  },
  /**
   * Thrown by slot edits and reported by the graph when a node fills slot `slot` of `owner` (a node
   * id or part id) that its part or fragment does not declare.
   */
  undeclaredSlot(owner: string, slot: string, declared: readonly string[]): string {
    return `"${owner}" has no slot "${slot}"; declared slots: ${declared.length === 0 ? 'none' : declared.join(', ')}`
  },
  /** Thrown or reported when metadata references a unit id that does not exist. */
  unitNotFound(kind: string, id: string): string {
    return `unknown ${kind} "${id}"`
  },
  /** Thrown or reported when an unqualified part id matches multiple libraries or plugins. */
  ambiguousUnitId(kind: string, id: string, candidates: readonly string[]): string {
    return `ambiguous ${kind} "${id}" (matches ${candidates.join(', ')}); qualify with <source>:<id>`
  },
  /** Thrown when a binding references a field not declared on a context unit. */
  contextFieldNotFound(contextId: string, field: string): string {
    return `context "${contextId}" has no field "${field}"`
  },
  /** Thrown when code generation is invoked with unresolved metadata graph problems. */
  metadataProblems(problems: readonly string[]): string {
    return `metadata problems:\n  ${problems.join('\n  ')}`
  },
  /** Thrown when creating a new unit file that already exists on disk. */
  unitExists(file: string): string {
    return `unit already exists at "${file}"`
  },
  /** Thrown when a plugin listed in `part.config.ts` cannot be located on disk. */
  pluginNotFound(entry: string, projectRoot: string): string {
    return `plugin "${entry}" referenced by "${projectRoot}" was not found`
  },
  /** Thrown when `plugin.json` cannot be parsed or lacks valid fields. */
  pluginManifestInvalid(file: string): string {
    return `${file}: invalid plugin manifest`
  },
  /** Thrown when a plugin `entry` module fails to load or does not export an `IPartPlugin`. */
  pluginEntryInvalid(file: string): string {
    return `${file}: plugin entry must default-export a valid IPartPlugin object`
  },
  /** Reported when config references an unregistered `http`, `router`, or `emit` extension name. */
  unknownPluginExtension(kind: string, name: string, available: readonly string[]): string {
    const suffix =
      available.length > 0 ? ` (registered: ${available.join(', ')})` : ' (none registered)'
    return `unknown ${kind} "${name}"${suffix}`
  },
  /**
   * Reported when a file under `framework/` imports a disallowed external package or `plugins/`
   * path.
   */
  frameworkImportForbidden(specifier: string): string {
    return `framework module cannot import "${specifier}" (only react, react-dom, oxc-parser, node:*, and type-only vite in vite-*.ts are allowed)`
  },
  /** Thrown when `part.config.ts` does not default-export a plain object literal. */
  invalidProjectConfig(file: string): string {
    return `${file}: part.config.ts must default-export a plain config object`
  },
  /** Reported or thrown when a declarative `part.config.ts` `boot` entry is invalid. */
  invalidBootEntry(entry: string, reason: string): string {
    return `part.config.ts (${entry}): ${reason}`
  },
  /** Prefixes a `part.config.ts` boot-entry unit/material diagnostic with its exact entry path. */
  bootEntryDiagnostic(entry: string, detail: string): string {
    return `part.config.ts (${entry}): ${detail}`
  },
  /** Reported when a store declares both `emit` and `source`. */
  storeConflictEmitSource(storePath: string): string {
    return `${storePath}: store cannot declare both "emit" and "source"`
  },
  /**
   * Reported when a store's `source` export does not expose `getState`, `setState`, and
   * `subscribe`.
   */
  storeSourceInvalid(exportName: string, missing: readonly string[]): string {
    return `store source "${exportName}" must expose getState, setState, and subscribe (missing: ${missing.join(', ')})`
  },
  /**
   * Reported when stream operation `op` of resource `resource` is declared or used wrongly;
   * `detail` names the rule it breaks.
   */
  streamOpInvalid(resource: string, op: string, detail: string): string {
    return `stream operation "${resource}.${op}" ${detail}`
  },
  /**
   * Reported when a `validateForm` step names no field: it would validate nothing and let a
   * multi-step form advance unchecked.
   */
  validateFormFieldsMissing(): string {
    return 'validateForm step must list at least one field of the form to validate'
  },
  /**
   * Reported when a `resource` step names operation `op` (empty: none) that resource `resource`
   * does not declare; `declared` lists the operations it has.
   */
  resourceOpUnknown(resource: string, op: string, declared: readonly string[]): string {
    return `resource operation "${op === '' ? resource : `${resource}.${op}`}" must name one operation of the resource: ${declared.map((name) => `${resource}.${name}`).join(', ')}`
  },
  /**
   * Reported when a `dispatch` step targets store `store`, which has no reducer; a step without an
   * action type is named as a dispatch only.
   */
  storeReducerMissing(store: string, type: string | undefined): string {
    return `${dispatchLabel(type)} targets store "${store}", which declares no reducer`
  },
  /** Edit detail when config key `key` names `name`, which the unit module does not export. */
  configExportMissing(key: string, name: string): string {
    return `${key} names "${name}", which the module does not export`
  },
  /** Reported when a `dispatch` step names no action type for store `store`. */
  storeActionMissing(store: string, declared: readonly string[]): string {
    return `dispatch must name an action of store "${store}"${declared.length > 0 ? `: ${declared.join(', ')}` : ''}`
  },
  /** Reported when a `dispatch` step sends an action type store `store` does not declare. */
  storeActionUnknown(store: string, type: string, declared: readonly string[]): string {
    return `dispatch "${type}" is not an action of store "${store}": ${declared.join(', ')}`
  },
  /** Reported when a unit makes a runtime import to a local file that is not a declared unit. */
  hiddenRuntimeImport(specifier: string): string {
    return `runtime import "${specifier}" targets a file that is not a declared unit (use import type for types or register it as a unit)`
  },
  /** Reported when an app unit imports editor-only runtime code from `framework/studio/`. */
  studioRuntimeForbidden(specifier: string): string {
    return `app unit cannot import editor-only runtime "${specifier}" from framework/studio/`
  },
  /** Reported when a `.ts`/`.tsx` source file exceeds the maximum allowed code-line count. */
  fileTooLong(codeLines: number, maxLines: number): string {
    return `file has ${codeLines} code lines (max ${maxLines})`
  },
  /** Reported when a function or method exceeds the maximum allowed code-line count. */
  functionTooLong(name: string, codeLines: number, maxLines: number): string {
    return `function "${name}" has ${codeLines} code lines (max ${maxLines})`
  },
  /** Reported when a `.tsx` file declares more than one top-level React component. */
  tooManyComponents(names: readonly string[]): string {
    return `TSX file declares ${names.length} React components (${names.join(', ')}); max 1 component per .tsx file`
  },
  /** Reported when a `transaction` step references an external `source` store that cannot roll back. */
  transactionExternalStore(storeId: string): string {
    return `transaction cannot include external "source" store "${storeId}" because external stores cannot roll back`
  },
  /** Reported when two plugins register duplicate emitter names or qualified part ids. */
  pluginConflict(
    kind: string,
    id: string,
    existingPlugin: string,
    conflictingPlugin: string
  ): string {
    return `plugin conflict on ${kind} "${id}": registered by both "${existingPlugin}" and "${conflictingPlugin}"`
  },
  /** Reported when a model schema fails the Standard Schema / adapter contract. */
  invalidModelSchema(schemaExport: string, detail: string): string {
    return `model schema "${schemaExport}" is invalid: ${detail}`
  },
  /** Reported when an enum model field lists no options. */
  modelEnumOptionsMissing(field: string): string {
    return `model field "${field}" is an enum without options; list the values it may hold`
  },
  /** Reported when a model field declares a type outside the supported field types. */
  modelFieldTypeUnknown(field: string, type: string, supported: readonly string[]): string {
    return `model field "${field}" has unsupported type "${type}"; use one of: ${supported.join(', ')}`
  },
  /** Reported when a node passes an undeclared slot name to a fragment. */
  unknownSlot(fragmentId: string, slotName: string): string {
    return `fragment "${fragmentId}" does not declare slot "${slotName}"`
  },
  /** Reported when a node omits a required named slot on a fragment. */
  missingRequiredSlot(fragmentId: string, slotName: string): string {
    return `fragment "${fragmentId}" requires slot "${slotName}"`
  },
  /** Thrown when a declared library directory cannot be located on disk. */
  libraryNotFound(alias: string, resolvedDir: string): string {
    return `library "${alias}" directory not found at "${resolvedDir}"`
  },
  /** Thrown when `part.libs.lock.json` fails JSON parsing or schema checks. */
  libraryLockInvalid(file: string, detail: string): string {
    return `${file}: invalid library lock file (${detail})`
  },
  /** Thrown when an edit command or payload is invalid. */
  editInvalidCommand(command: string, detail: string): string {
    return `edit command "${command}": ${detail}`
  },
  /**
   * Thrown by `setDefineConfigText` when a key of the dotted config path is missing; the console
   * shows it when a structured governance edit names a row the source no longer has.
   */
  configTextPathMissing(path: string): string {
    return `config path "${path}" not found`
  },
  /**
   * Detail of the `set-config-text` refusal when the path ends at a value that is not a plain
   * string (a number, flag, object or template with expressions), which a text cell cannot edit.
   */
  configTextNotText(path: string): string {
    return `config path "${path}" is not a text value`
  },
  /** Thrown when an edit command cannot locate its target page, node, or unit. */
  editTargetNotFound(kind: string, id: string): string {
    return `edit target ${kind} "${id}" not found`
  },
  /** Thrown when an edit command targets a fragment a library or plugin ships. */
  fragmentReadOnly(id: string): string {
    return `fragment "${id}" belongs to its library or plugin and cannot be edited`
  },
  /** Thrown when a preset spec or lock file is missing or invalid. */
  presetInvalid(pathOrId: string, detail: string): string {
    return `preset "${pathOrId}": ${detail}`
  },
  /** Thrown when `initProjectFromPreset` fails at any step after rolling back targetDir. */
  presetInitFailed(step: string, targetDir: string, detail: string): string {
    return `preset init failed at step "${step}" for "${targetDir}" (rolled back): ${detail}`
  },
  /** Thrown when `initProjectFromPreset` receives an existing or disallowed target directory. */
  presetTargetInvalid(targetDir: string, detail: string): string {
    return `preset target "${targetDir}": ${detail}`
  },
  /** Thrown when `executeMcpTool` receives an unregistered tool name. */
  mcpInvalidTool(name: string): string {
    return `unknown MCP tool "${name}"`
  },
  /** Thrown when an address string does not match the canonical `<kind>:<id>[#<subpath>]` grammar. */
  invalidAddress(raw: string, detail: string): string {
    return `invalid address "${raw}": ${detail}`
  },
  /** Thrown when a canonical address cannot be found in the project graph. */
  unknownAddress(raw: string, suggestions: readonly string[]): string {
    const hint = suggestions.length > 0 ? ` (did you mean: ${suggestions.join(', ')}?)` : ''
    return `unknown address "${raw}"${hint}`
  },
  /** Thrown when `remove_unit` refuses to delete a unit that is still referenced. */
  unitReferenced(address: string, referrers: readonly string[]): string {
    return `cannot remove "${address}" while referenced by: ${referrers.join(', ')}`
  },
  /** Reported when a project or library part uses an `any` prop without an explicit reason. */
  propAnyForbidden(partId: string, propName: string): string {
    return `part "${partId}" prop "${propName}" uses "any" without an opt-out reason`
  },
  /** Reported or thrown when the project dev server cannot be reached for agent-map sync. */
  agentDevServerUnreachable(url: string): string {
    return `agent-map dev server unreachable at "${url}"`
  },
  /** Answer of a page write refused because the page changed outside since its base revision. */
  pageConflict(pageId: string): string {
    return `page "${pageId}" changed since it was loaded; reload it before editing`
  },
  /** Thrown when `POST /__part/agent/focus` targets an address missing from the project graph. */
  agentFocusUnknownAddress(address: string): string {
    return `agent focus target "${address}" does not exist in the project graph`
  },
  /** Reported when an effect material uses generic `IEffectContext` despite generated project types. */
  genericEffectContext(effectId: string): string {
    return `effect "${effectId}" uses generic IEffectContext; migrate to generated IProjectEffectContext<'${effectId}'>`
  },
  /** Reported when a project or app part exceeds the 150 code-line granularity ceiling. */
  partTooLarge(partId: string, lines: number, limit: number): string {
    return `part "${partId}" has ${lines} code lines (limit ${limit}); split into fine-grained parts or a metadata fragment`
  },
  /** Reported when a part or page renders literal user-facing text instead of `$t` / bound props. */
  partLiteralText(where: string, sample: string): string {
    return `${where} contains literal user-facing text "${sample}"; bind via $t message keys or props`
  },
  /** Reported when a part calls `fetch`, `httpRequest`, or a resource directly. */
  partFetches(partId: string, callee: string): string {
    return `part "${partId}" performs network/resource call "${callee}"; move data fetching to resources and effects`
  },
  /** Reported when a hand-written part has no valid `escape` declaration. */
  partEscapeMissing(partId: string, problem: string): string {
    return `part "${partId}" ${problem}; declare escape: { reason, kind } with kind dom-measure, third-party, native-render, ui-state or primitive, or express it in metadata`
  },
  /** Reported when a part imports or renders another part. */
  partComposesPart(partId: string, other: string): string {
    return `part "${partId}" composes "${other}"; compose parts in a page or fragment tree`
  },
  /** Reported when a part maps a data list to JSX. */
  partMapsList(partId: string): string {
    return `part "${partId}" maps a list to JSX; use a metadata template`
  },
  /** Reported when a part keeps state its escape does not list as transient. */
  partBusinessState(partId: string, name: string): string {
    return `part "${partId}" keeps state "${name}"; move it to a store or sectionStore, or list it in escape.transient when it is UI-only`
  },
  /** Reported when a part imports a store or resource module. */
  partSideEffect(partId: string, module: string): string {
    return `part "${partId}" imports "${module}"; side effects belong in effects, the part emits an event`
  },
  /** Reported when a part folder or one of its functions is over its line bound. */
  partLeafTooLarge(partId: string, what: string, lines: number, limit: number): string {
    return `part "${partId}" ${what} has ${lines} lines (max ${limit}); split it into smaller leaves and metadata`
  },
  /** Reported when a part contains a pattern metadata can express. */
  partMetadataPattern(partId: string, pattern: string, form: string): string {
    return `part "${partId}" has ${pattern}; express it in metadata as ${form}`
  },
  /** Reported when a part uses an undeclared event or emits a value without a payload. */
  partEventUndeclared(partId: string, event: string, problem: string): string {
    return `part "${partId}" event "${event}" ${problem}; declare it in events and its value in eventPayloads`
  },
  /** Reported when a hand-written part renders literal user-facing text. */
  partLiteralTextInLeaf(partId: string): string {
    return `part "${partId}" renders literal text; take text from props or messages`
  },
  /** Reported when a part or fragment only forwards to another unit. */
  passThrough(address: string): string {
    return `${address} only forwards to another unit; remove the layer`
  },
  /** Reported when an exemption ledger entry is stale. */
  exemptionStale(gap: string, problem: string): string {
    return `exemption "${gap}" is stale: ${problem}; remove the entry`
  },
  /** Reported when an exemption ledger holds more entries than its budget. */
  exemptionOverBudget(count: number, budget: number): string {
    return `part.exemptions.json has ${count} entries over its budget ${budget}; fix a generator gap instead`
  },
  /** Reported when declared examples leave some props without a value. */
  partPropsWithoutExample(partId: string, names: string): string {
    return `part "${partId}" has no example for props ${names}; add them to examples`
  },
  /** Reported when a page JSON delegates its UI to a single coarse non-library part blob. */
  pageTooCoarse(pageId: string, detail: string): string {
    return `page "${pageId}" is too coarse (${detail}); compose pages from fine-grained parts and fragments`
  },
  /** Reported when an app has hand-written TSX/CSS outside bootstrap or inline GLSL in app parts. */
  appHandwrittenUi(filePath: string, reason: string): string {
    return `${filePath}: ${reason}`
  },
  /** Reported when a message key is missing from `zh` or `en`. */
  messageKeyMissing(unitId: string, key: string, missingLocale: string): string {
    return `messages "${unitId}": key "${key}" is missing in locale "${missingLocale}"`
  },
  /** Reported when a message key is never referenced in the project. */
  messageKeyUnused(unitId: string, key: string): string {
    return `messages "${unitId}": key "${key}" is unused`
  },
  /** Reported when an app part renders more than one non-intrinsic component in JSX. */
  appPartComposes(partId: string, components: readonly string[]): string {
    return `app part "${partId}" composes ${components.length} components (${components.join(', ')}); at most 1 library component is allowed per app part`
  },
  /** Reported when an app part uses React state/effect hooks. */
  appPartState(partId: string, hookName: string): string {
    return `app part "${partId}" uses "${hookName}"; move state and side effects to stores, derives, and effects`
  },
  /** Reported when an app part exceeds 60 code lines or 12 JSX elements. */
  appPartTooLarge(partId: string, lines: number, jsxCount: number): string {
    return `app part "${partId}" has ${lines} code lines (max 60) and ${jsxCount} JSX elements (max 12)`
  },
  /** Reported when a helper/hook contains JSX or exceeds 80 code lines. */
  appHelperUi(filePath: string, reason: string): string {
    return `${filePath}: ${reason}`
  },
  /** Reported when an app part calls a message function or renders literal user-facing text. */
  appPartText(where: string, sample: string): string {
    return `${where} owns text ("${sample}"); bind all user-facing text via $t props in page JSON`
  },
  /** Reported when project code imports a third-party package absent from the derived closure. */
  undeclaredDependency(filePath: string, pkgName: string): string {
    return `${filePath}: imports undeclared third-party package "${pkgName}"; enable its integration in part.config.ts`
  },
  /** Reported when an enabled integration has no references in project metadata. */
  unusedIntegration(integrationId: string, pluginName: string): string {
    return `integration "${integrationId}" (plugin "${pluginName}") is enabled but unused in project metadata`
  },
  /** Reported when a project enables a blocked or tenant-disallowed integration. */
  integrationNotApproved(integrationId: string, reason: string): string {
    return `integration "${integrationId}" is not approved (${reason})`
  },
  /** Reported when a project's locked integration version drifts from the platform registry. */
  integrationVersionDrift(
    integrationId: string,
    lockedVersion: string,
    registryVersion: string
  ): string {
    return `integration "${integrationId}" version drift: project has "${lockedVersion}", registry has "${registryVersion}"`
  },
  /** Reported when a project effect dispatches multiple behaviours on a string action field. */
  effectActionSwitch(effectId: string, target: string, branchCount: number): string {
    return `effect "${effectId}" dispatches ${branchCount} string branches on "${target}"; split into one focused effect per user action`
  },
  /** Reported when a project effect or derive exceeds the 150 code-line granularity ceiling. */
  unitTooLarge(kind: string, unitId: string, lines: number, limit: number): string {
    return `${kind} "${unitId}" has ${lines} code lines (max ${limit}); split into focused single-concern ${kind}s`
  },
  /** Reported when a page or fragment holds more nodes of its own than one agent read returns. */
  treeTooLarge(kind: string, id: string, nodes: number, limit: number): string {
    return `${kind} "${id}" has ${nodes} nodes of its own (max ${limit}); move a subtree into a fragment with wrap-fragment and mode "extract"`
  },
  /** Reported when a library or plugin part omits a non-empty `examples` / `editor.examples` list. */
  partExampleMissing(partId: string): string {
    return `library part "${partId}" is missing non-empty examples (declare examples or editor.examples in definePart)`
  },
  /**
   * Reported when user-facing UI copy contains implementation jargon, file paths, or untranslated
   * English in zh.
   */
  uiJargon(where: string, detail: string): string {
    return `${where} contains UI jargon (${detail}); rewrite in plain user language`
  },
  /**
   * Reported when a project theme rule uses a descendant selector, `!important`, or an ad-hoc
   * page-layout class rule outside registered part variants.
   */
  themeRawCss(themeId: string, detail: string): string {
    return `theme "${themeId}" contains raw CSS escape hatch (${detail}); compose layout via parts and props`
  },
  /** Reported when the value of one rule breaks the limits the rule declares. */
  ruleInvalid(id: string, path: string, problem: string): string {
    return `rule "${path}" of rules "${id}": ${problem}`
  },
  /** Reported when a project style unit does more than restyle the classes its plugins define. */
  styleRawCss(styleId: string, detail: string): string {
    return `style "${styleId}" contains raw CSS (${detail}); restyle library classes, and compose layout via parts and props`
  },
  /**
   * Reported when `<appRoot>/src/` contains a hand-written client app logic `.ts` module or
   * hand-wired client bootstrap logic.
   */
  appSrcHandwrittenLogic(filePath: string, detail?: string): string {
    const suffix = detail !== undefined ? ` (${detail})` : ''
    return `${filePath}: hand-written client app logic under src/ is forbidden${suffix}; move runtime behavior into metadata effects, hooks, and stores`
  },
  /**
   * Reported when a metadata unit writes a `locale === 'zh' ? '...' : '...'` bilingual text
   * ternary.
   */
  localeTernaryText(where: string, sample: string): string {
    return `${where} uses a locale ternary for user-facing text ("${sample}"); move copy to messages/*.ts`
  },
  /**
   * Reported when a page, fragment, or layout node sets layout/color/spacing properties via inline
   * `style`.
   */
  inlineStyleLayout(where: string, props: readonly string[]): string {
    return `${where} uses inline style for layout/theme properties (${props.join(', ')}); use layout parts and design tokens`
  },
  /** Thrown when `@tailwindcss/oxide` fails while scanning project roots for CSS candidates. */
  tailwindScanFailed(roots: readonly string[]): string {
    return `Tailwind CSS candidate scan failed for roots (${roots.join(', ')})`
  },
  /** Thrown when compiled Tailwind CSS is missing rules for declared `className` tokens. */
  tailwindCoverageMissing(missing: readonly string[]): string {
    return `Tailwind CSS coverage check failed: missing rules for ${missing.join(', ')}`
  },
  /** Thrown when `startProjectViteDevServer` is asked to bind to a non-loopback host. */
  devServerNonLoopbackHost(host: string): string {
    return `Project Vite dev server must bind to loopback (got "${host}")`
  },
  /** Thrown or returned when a dev host request names a project id that was not discovered. */
  devProjectNotFound(projectId: string): string {
    return `Unknown dev project "${projectId}"`
  },
  /** Graph problem for a store binding whose `select` path is missing. */
  bindingSelectMissing(prop: string, store: string): string {
    return `binding "${prop}" reads store "${store}" without a select path`
  },
  /** Check finding for a grid region that shares cells with a sibling region. */
  layoutCellOverlap(nodeId: string, otherId: string): string {
    return `node "${nodeId}": grid cell overlaps node "${otherId}"`
  },
  /** Check finding for a grid region that ends past the container's column count. */
  layoutCellOutOfGrid(nodeId: string, lastColumn: number, columns: number): string {
    return `node "${nodeId}": grid cell ends at column ${lastColumn}, past the ${columns} columns of its grid`
  },
  /** Check finding for a slot placeholder repeated in one layout tree. */
  layoutSlotDuplicate(slot: string, nodeId: string, firstId: string): string {
    return `node "${nodeId}": slot "${slot}" is already placed in node "${firstId}"`
  },
  /** Graph problem for a binding key the binding kind does not define. */
  bindingKeyUnknown(prop: string, kind: string, key: string): string {
    return `binding "${prop}" has unknown ${kind} binding key "${key}"`
  },
  /** Edit detail when `columns-from-source` targets a node with no bound `rows` or `source`. */
  dataNoRowsSource(nodeId: string): string {
    return `node "${nodeId}" binds no rows or source`
  },
  /**
   * Edit detail when a data generator needs the item fields of a source the scanner could not type
   * as a list of objects; names the source so the user can fix its type.
   */
  dataItemUnknown(source: string): string {
    return `the item type of ${source} is unknown; type it as a list of objects`
  },
  /** Edit detail when a data generator names a model, effect or other unit the project lacks. */
  dataUnknownUnit(kind: string, id: string): string {
    return `unknown ${kind} "${id}"`
  },
  /** Edit detail when a data generator runs without the scanned project it reads types from. */
  dataNeedsProject(): string {
    return 'needs the scanned project'
  }
} as const

/**
 * Default texts of nodes a generator creates. Written once into the messages unit as editable
 * messages; read by `generate-form`.
 */
export const generatedText = {
  /** Label of the submit button of a generated form, per locale. */
  submitLabel: { zh: '提交', en: 'Submit' }
} as const
