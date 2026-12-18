/**
 * Host toolchain error codes (`part.host`): scanner, graph, check, config-rewrite, and generator.
 * Every thrown error preserves the native Error type, carries `source` and `code`, and retains
 * `cause`.
 */
import type { ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for the framework host toolchain. */
export const ERROR_SOURCE = 'part.host' as const

/** Alias for `ERROR_SOURCE` kept for callers referencing the host error domain explicitly. */
export const HOST_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by scanner, graph, check, config-rewrite, and codegen. */
export const HostErrorCode = {
  /** Source file failed syntax parsing. */
  PARSE_FAILED: 'PARSE_FAILED',
  /** Unit config argument is not a plain literal object. */
  CONFIG_NOT_LITERAL: 'CONFIG_NOT_LITERAL',
  /** Unit module default export does not call the expected `defineXXX` factory. */
  INVALID_DEFAULT_EXPORT: 'INVALID_DEFAULT_EXPORT',
  /**
   * A unit module file or part folder name is not a lowercase kebab-case id (`[a-z0-9][a-z0-9-]*`);
   * the message names the file. Rename it; ids are derived from file names.
   */
  INVALID_UNIT_ID: 'INVALID_UNIT_ID',
  /** A unit config references a material export name that the module does not export. */
  MATERIAL_MISSING: 'MATERIAL_MISSING',
  /** A recursive fragment references itself without passing through a `template` or `when` guard. */
  INFINITE_FRAGMENT_RECURSION: 'INFINITE_FRAGMENT_RECURSION',
  /**
   * A `{ $prop }` reference inside a fragment names a prop the fragment does not declare in its
   * `props`. The reference could never receive a host value; declare the prop or fix the name.
   */
  FRAGMENT_PROP_UNKNOWN: 'FRAGMENT_PROP_UNKNOWN',
  /**
   * A recursive fragment declares `props`. It renders through one shared wrapper that passes no
   * host props, so every `{ $prop }` inside it would take its default. Remove the props, or read
   * per-item data with `{ $item }` instead.
   */
  RECURSIVE_FRAGMENT_PROPS: 'RECURSIVE_FRAGMENT_PROPS',
  /**
   * A part's `editor.preview.parents` names an ancestor that resolves to no part. The preview could
   * not mount the part inside it; fix the part id or remove the ancestor.
   */
  PREVIEW_PARENT_UNKNOWN: 'PREVIEW_PARENT_UNKNOWN',
  /**
   * A page or fragment node sets a prop or bind its part does not declare (`className` and `style`
   * are accepted on every node). The value would reach nothing; remove it or use a declared prop.
   */
  NODE_PROP_UNKNOWN: 'NODE_PROP_UNKNOWN',
  /** Referenced unit id does not exist in the project or registered plugins. */
  UNIT_NOT_FOUND: 'UNIT_NOT_FOUND',
  /** Unqualified part id matches multiple libraries or plugins and requires `<source>:<id>`. */
  AMBIGUOUS_UNIT_ID: 'AMBIGUOUS_UNIT_ID',
  /** Referenced context field is not declared on the context unit. */
  CONTEXT_FIELD_NOT_FOUND: 'CONTEXT_FIELD_NOT_FOUND',
  /** Code generation refused to run because the metadata graph contains problems. */
  METADATA_PROBLEMS: 'METADATA_PROBLEMS',
  /** Attempted to create a unit file that already exists. */
  UNIT_EXISTS: 'UNIT_EXISTS',
  /** Plugin referenced in `part.config.ts` was not found. */
  PLUGIN_NOT_FOUND: 'PLUGIN_NOT_FOUND',
  /** Plugin manifest `plugin.json` is malformed. */
  PLUGIN_MANIFEST_INVALID: 'PLUGIN_MANIFEST_INVALID',
  /** Plugin entry module failed to load or did not export a valid `IPartPlugin`. */
  PLUGIN_ENTRY_INVALID: 'PLUGIN_ENTRY_INVALID',
  /**
   * A `field` node, `{ $field }` / `{ $form }` binding or `submitForm` step has no ancestor
   * `node.form`, or its engine has no scope adapters; move the node under a form or pick an engine
   * that declares `scope`.
   */
  FORM_SCOPE_MISSING: 'FORM_SCOPE_MISSING',
  /**
   * A `validateForm` page step lists no fields (an empty or missing list), so it would validate
   * nothing and a wizard would advance unchecked. Reported as a graph problem; list the fields of
   * the current step.
   */
  FORM_STEP_INVALID: 'FORM_STEP_INVALID',
  /** Project or unit config names an unregistered plugin emitter or feature. */
  UNKNOWN_PLUGIN_EXTENSION: 'UNKNOWN_PLUGIN_EXTENSION',
  /** Framework source file violated the dependency boundary (disallowed external or plugin import). */
  FRAMEWORK_IMPORT_FORBIDDEN: 'FRAMEWORK_IMPORT_FORBIDDEN',
  /** Project `part.config.ts` does not default-export a plain object literal. */
  INVALID_PROJECT_CONFIG: 'INVALID_PROJECT_CONFIG',
  /** Store declared both `emit` and `source`. */
  STORE_CONFLICT_EMIT_SOURCE: 'STORE_CONFLICT_EMIT_SOURCE',
  /** Store `source` export does not define `getState`, `setState`, and `subscribe`. */
  STORE_SOURCE_INVALID: 'STORE_SOURCE_INVALID',
  /** Unit performed a runtime import of an unregistered local module. */
  HIDDEN_RUNTIME_IMPORT: 'HIDDEN_RUNTIME_IMPORT',
  /** Source file exceeds the 300 code-line limit. */
  FILE_TOO_LONG: 'FILE_TOO_LONG',
  /** Function or method exceeds the 150 code-line limit. */
  FUNCTION_TOO_LONG: 'FUNCTION_TOO_LONG',
  /**
   * A resource `streams` entry is inconsistent, or a stream operation is used like a read or write:
   * not an operation, also a read, unknown fold export, `append` without a positive `maxItems`,
   * used in `tags`/`invalidates`/`invalidatesTags`, or called by a page `resource` step. Fix the
   * resource or page config.
   */
  STREAM_OP_INVALID: 'STREAM_OP_INVALID',
  /**
   * A page `resource` step names no operation, or a step or an effect names one its resource does
   * not declare. Write the step as `<resource>.<operation>`, and in the effect call the resource
   * that has the operation.
   */
  RESOURCE_OP_UNKNOWN: 'RESOURCE_OP_UNKNOWN',
  /**
   * A page `dispatch` step targets a store without a reducer, or an action type the store does not
   * declare in `actions`. Give the store a reducer or dispatch one of its declared actions.
   */
  STORE_ACTION_UNKNOWN: 'STORE_ACTION_UNKNOWN',
  /** TSX file declares more than one top-level React component. */
  TOO_MANY_COMPONENTS: 'TOO_MANY_COMPONENTS',
  /** Two or more `errors/*.ts` units declared the same application error code. */
  DUPLICATE_ERROR_CODE: 'DUPLICATE_ERROR_CODE',
  /** An effect `raises` declaration or event-chain `catch` references an undeclared error code. */
  UNKNOWN_ERROR_CODE: 'UNKNOWN_ERROR_CODE',
  /**
   * An effect calls `raise('CODE')` / `ctx.raise('CODE')` for a code missing from `errors/*.ts` or
   * `config.raises`.
   */
  UNDECLARED_ERROR_RAISE: 'UNDECLARED_ERROR_RAISE',
  /**
   * A page route extra (`loader`, `action`, `guard`, `leaveGuard`) references an invalid or missing
   * unit.
   */
  INVALID_ROUTE_EXTRA: 'INVALID_ROUTE_EXTRA',
  /**
   * A literal ARIA or behavior IDREF (`labelledby`, `describedby`, `controls`) references a missing
   * page id.
   */
  ARIA_IDREF_MISSING: 'ARIA_IDREF_MISSING',
  /**
   * A page node's `agent` declaration is invalid: `events` empty or not a list of strings, an event
   * the node has no `on` steps for, or a `describe` that is neither text nor `$t`. Fix the page
   * JSON; until then agents get nothing from that node.
   */
  AGENT_EVENT_INVALID: 'AGENT_EVENT_INVALID',
  /**
   * A part's `major` or `migrations` are invalid: `major` not a positive integer, a step `from`
   * missing, repeated or outside the older majors, an unknown operation, or an operation field of
   * the wrong type. Fix the part definition; until then its nodes cannot be migrated.
   */
  PART_MIGRATION_INVALID: 'PART_MIGRATION_INVALID',
  /**
   * A page node was written for an older major of its part (`partMajor` below the part's `major`,
   * left out = 1). Run `partom migrate --write` to rewrite it with the part's migrations.
   */
  PART_MAJOR_OUTDATED: 'PART_MAJOR_OUTDATED',
  /**
   * A page node names a major its part does not have (`partMajor` above the part's `major`), or a
   * `partMajor` that is not a positive integer. Fix the page JSON.
   */
  PART_MAJOR_UNKNOWN: 'PART_MAJOR_UNKNOWN',
  /**
   * Thrown by `partom migrate` when the migrated project fails the contract check; nothing is
   * written. The failing node addresses and their findings are on `cause`; fix those nodes by
   * hand.
   */
  PART_MIGRATION_FAILED: 'PART_MIGRATION_FAILED',
  /**
   * A hook's `major` or `migrations` are invalid: the `PART_MIGRATION_INVALID` rules over the
   * hook's `args`, and `renameEvent` is not allowed because hooks have no events. Fix the hook
   * definition; until then its entries cannot be migrated.
   */
  HOOK_MIGRATION_INVALID: 'HOOK_MIGRATION_INVALID',
  /**
   * A node's hook entry was written for an older major of its hook (entry `major` below the hook's
   * `major`, left out = 1). Reported at `<node address>#hook:<as>`; run `partom migrate --write`.
   */
  HOOK_MAJOR_OUTDATED: 'HOOK_MAJOR_OUTDATED',
  /**
   * A node's hook entry names a major its hook does not have, or a `major` that is not a positive
   * integer. Reported at `<node address>#hook:<as>`; fix the entry.
   */
  HOOK_MAJOR_UNKNOWN: 'HOOK_MAJOR_UNKNOWN',
  /**
   * A `defineFlow` unit is malformed: no steps, a `start` or transition target that is not a step,
   * a `when` that is not a derive, a step `features` list that is not distinct strings, or a step
   * name that is not kebab-case. Reported as an error finding on the flow file; fix the flow. A
   * flow whose Features are not provided is a state reported by `flowStatus`, not this code.
   */
  FLOW_INVALID: 'FLOW_INVALID',
  /**
   * A rule of a `defineRules` unit breaks its own limits: a number outside `min`/`max`, or a value
   * that is not one of `options`. Reported at `rules:<id>#<path>`; set an allowed value, or change
   * the limit when the limit itself is wrong.
   */
  RULE_INVALID: 'RULE_INVALID',
  /**
   * An effect declares a Feature that no enabled plugin provides, so the generated runner cannot
   * pass it. Reported as a warning finding on the effect file; enable a providing plugin or drop
   * the declaration.
   */
  FEATURE_NOT_PROVIDED: 'FEATURE_NOT_PROVIDED',
  /** A `transaction` event step references an external `source` store that cannot roll back. */
  TRANSACTION_EXTERNAL_STORE: 'TRANSACTION_EXTERNAL_STORE',
  /** Two plugins registered conflicting emitter names or duplicate qualified unit ids. */
  PLUGIN_CONFLICT: 'PLUGIN_CONFLICT',
  /**
   * A model declared a `schema` that is neither a Standard Schema (`~standard`) nor backed by an
   * adapter.
   */
  INVALID_MODEL_SCHEMA: 'INVALID_MODEL_SCHEMA',
  /**
   * A model field declares a `type` the form runtime does not support (for example `color`). The
   * runtime would give it no default, parser or control; the author picks one of the listed types.
   */
  MODEL_FIELD_TYPE_UNKNOWN: 'MODEL_FIELD_TYPE_UNKNOWN',
  /**
   * A model field of type `enum` lists no `options`: its select would offer nothing and every
   * non-empty value would fail validation. The author lists the values the field may hold.
   */
  MODEL_ENUM_OPTIONS_MISSING: 'MODEL_ENUM_OPTIONS_MISSING',
  /** A node supplied a named slot not declared on the target fragment. */
  UNKNOWN_SLOT: 'UNKNOWN_SLOT',
  /** A node omitted a slot marked `required: true` on the target fragment. */
  MISSING_REQUIRED_SLOT: 'MISSING_REQUIRED_SLOT',
  /** A declared library project directory was not found on disk. */
  LIBRARY_NOT_FOUND: 'LIBRARY_NOT_FOUND',
  /** A project `part.libs.lock.json` file is malformed or unsupported. */
  LIBRARY_LOCK_INVALID: 'LIBRARY_LOCK_INVALID',
  /** An edit command name or payload is invalid. */
  EDIT_INVALID_COMMAND: 'EDIT_INVALID_COMMAND',
  /** An edit command targeted a page, node, or unit that does not exist. */
  EDIT_TARGET_NOT_FOUND: 'EDIT_TARGET_NOT_FOUND',
  /**
   * An edit command targeted a fragment a library or plugin ships (`fragment:<source>:<id>`). That
   * fragment's file belongs to its package, so the project cannot change it; the caller edits a
   * project fragment or copies the instance instead.
   */
  FRAGMENT_READ_ONLY: 'FRAGMENT_READ_ONLY',
  /** A preset specification or `.partom-preset-lock.json` file is missing or invalid. */
  PRESET_INVALID: 'PRESET_INVALID',
  /** Initializing a project from a preset failed and the target directory was rolled back. */
  PRESET_INIT_FAILED: 'PRESET_INIT_FAILED',
  /** Preset initialization target directory is invalid or already exists. */
  PRESET_TARGET_INVALID: 'PRESET_TARGET_INVALID',
  /** An MCP request invoked an unknown tool name. */
  MCP_INVALID_TOOL: 'MCP_INVALID_TOOL',
  /** A canonical address string is syntactically malformed. */
  INVALID_ADDRESS: 'INVALID_ADDRESS',
  /** A canonical address does not resolve to any entity in the project (includes suggestions). */
  UNKNOWN_ADDRESS: 'UNKNOWN_ADDRESS',
  /** Attempted to remove a unit that is still referenced by other units or pages. */
  UNIT_REFERENCED: 'UNIT_REFERENCED',
  /**
   * Material code drifted from its declared unit config (undeclared or unused
   * store/resource/feature).
   */
  CONTRACT_DRIFT: 'CONTRACT_DRIFT',
  /** A project or library part declared an `any` prop without an explicit opt-out reason. */
  PROP_ANY_FORBIDDEN: 'PROP_ANY_FORBIDDEN',
  /**
   * Dev server for the project is not running or unreachable for agent-map reporting or
   * `graph_focus`.
   */
  AGENT_DEV_SERVER_UNREACHABLE: 'AGENT_DEV_SERVER_UNREACHABLE',
  /** `POST /__part/agent/focus` received an address that does not exist in the project graph. */
  AGENT_FOCUS_UNKNOWN_ADDRESS: 'AGENT_FOCUS_UNKNOWN_ADDRESS',
  /**
   * `POST /__part/page/<id>?base=<rev>` was based on a revision older than an outside change of
   * that page (an agent editing the file). The write is refused so it cannot erase the change; the
   * editor reloads the page and the person edits again.
   */
  PAGE_CONFLICT: 'PAGE_CONFLICT',
  /**
   * An effect material uses generic `IEffectContext` in a project that has generated per-unit types
   * (`IProjectEffectContext<'id'>`).
   */
  GENERIC_EFFECT_CONTEXT: 'GENERIC_EFFECT_CONTEXT',
  /** A project or app part TSX file exceeds the 150 code-line granularity ceiling. */
  PART_TOO_LARGE: 'PART_TOO_LARGE',
  /**
   * A project or app part renders a literal user-facing JSX text/string, or a page JSON carries a
   * literal user-facing string prop instead of `$t` / bound props.
   */
  PART_LITERAL_TEXT: 'PART_LITERAL_TEXT',
  /** A part directly calls `fetch`, `httpRequest`, or a resource instead of using effects/stores. */
  PART_FETCHES: 'PART_FETCHES',
  /**
   * Strict: a part with a hand-written component has no `escape: { reason, kind }`, an empty
   * reason, or a kind other than `dom-measure`, `third-party`, `native-render`, `ui-state` or
   * `primitive`. Hand-written parts are allowed only as escape leaves; the author declares why
   * metadata cannot express it.
   */
  PART_ESCAPE_MISSING: 'PART_ESCAPE_MISSING',
  /**
   * Strict: a part imports a value from another part folder or renders another part's component.
   * Composition belongs in metadata; the author moves it to a page or fragment tree.
   */
  PART_COMPOSES_PART: 'PART_COMPOSES_PART',
  /**
   * Strict: a part maps a data list to JSX. Lists are metadata `template` nodes; only a
   * `native-render` part (a virtual scroller) draws its own rows.
   */
  PART_MAPS_LIST: 'PART_MAPS_LIST',
  /**
   * Strict: a part keeps state (`useState`/`useReducer`) whose name `escape.transient` does not
   * list. Business state lives in a store or `sectionStore`; only UI-only state may stay.
   */
  PART_BUSINESS_STATE: 'PART_BUSINESS_STATE',
  /**
   * Strict: a part imports a store or resource module. Side effects and store writes are effects;
   * the part emits an event instead.
   */
  PART_SIDE_EFFECT: 'PART_SIDE_EFFECT',
  /**
   * Strict: a part folder is over 150 lines or one of its functions is over 80 lines. The author
   * splits it into smaller leaves and metadata.
   */
  PART_LEAF_TOO_LARGE: 'PART_LEAF_TOO_LARGE',
  /**
   * Strict: a part contains a pattern metadata can express (prop conditional, side-effect handler,
   * static composition, class branch on a prop). The finding's `fix` names the metadata form.
   */
  PART_METADATA_PATTERN: 'PART_METADATA_PATTERN',
  /**
   * Strict: a part calls or passes a callback prop `onX` that `events` does not declare, or emits a
   * value without an `eventPayloads` entry. The author declares the event and its payload.
   */
  PART_EVENT_UNDECLARED: 'PART_EVENT_UNDECLARED',
  /**
   * Strict: a part whose JSX is one component receiving the part's props, or a fragment whose tree
   * is one bare node, only forwards to another unit. The author removes the layer.
   */
  PASS_THROUGH: 'PASS_THROUGH',
  /**
   * Strict: a `part.exemptions.json` entry is stale: its gap test is no longer an `it.fails` test
   * with that title, the entry is incomplete, or it exempts no current finding. The author removes
   * it.
   */
  EXEMPTION_STALE: 'EXEMPTION_STALE',
  /**
   * Strict: `part.exemptions.json` holds more entries than its `budget`. The budget only goes down;
   * the author fixes a generator gap instead of raising it.
   */
  EXEMPTION_OVER_BUDGET: 'EXEMPTION_OVER_BUDGET',
  /**
   * A page JSON tree is a single non-library part (or shell + 1 hand-written app view blob), or
   * references an app part exceeding the granularity ceiling.
   */
  PAGE_TOO_COARSE: 'PAGE_TOO_COARSE',
  /**
   * An app contains hand-written TSX/CSS under `src/` outside declared bootstrap files, or inlines
   * raw GLSL shaders inside app parts.
   */
  APP_HANDWRITTEN_UI: 'APP_HANDWRITTEN_UI',
  /** A message catalog key is missing from a required locale (`zh` or `en`). */
  MESSAGE_KEY_MISSING: 'MESSAGE_KEY_MISSING',
  /** A message catalog key is declared in `messages/` but never referenced in the project. */
  MESSAGE_KEY_UNUSED: 'MESSAGE_KEY_UNUSED',
  /**
   * An app part renders more than one library/external component in JSX (composition belongs in
   * page JSON or fragments).
   */
  APP_PART_COMPOSES: 'APP_PART_COMPOSES',
  /**
   * An app part calls `useState`, `useReducer`, `useEffect`, or `useLayoutEffect` (state/effects
   * belong in stores, derives, and effects).
   */
  APP_PART_STATE: 'APP_PART_STATE',
  /** An app part exceeds 60 code lines or 12 JSX elements. */
  APP_PART_TOO_LARGE: 'APP_PART_TOO_LARGE',
  /**
   * A file in `helpers/` or `hooks/` contains JSX or a helper exceeds 80 code lines (helpers must
   * be pure data functions).
   */
  APP_HELPER_UI: 'APP_HELPER_UI',
  /**
   * An app part calls a message function (e.g. `tConsole`) or renders literal user-facing text
   * instead of receiving text via `$t`-bound props.
   */
  APP_PART_TEXT: 'APP_PART_TEXT',
  /** Project or generated code imports a third-party package not in the enabled integration closure. */
  UNDECLARED_DEPENDENCY: 'UNDECLARED_DEPENDENCY',
  /** A Preset theme strategy specifies a non-whitelisted or path-traversing entry CSS filename. */
  INVALID_THEME_ENTRY_CSS: 'INVALID_THEME_ENTRY_CSS',
  /** A downstream scope attempts to replace or remove a locked Org/Workspace risk override rule. */
  PRESET_OVERRIDE_LOCKED: 'PRESET_OVERRIDE_LOCKED',
  /** An enabled integration plugin is not referenced by any metadata in the project. */
  UNUSED_INTEGRATION: 'UNUSED_INTEGRATION',
  /** A project enables an integration that is blocked or not permitted for its tenant. */
  INTEGRATION_NOT_APPROVED: 'INTEGRATION_NOT_APPROVED',
  /** A project's locked integration version differs from the platform registry version. */
  INTEGRATION_VERSION_DRIFT: 'INTEGRATION_VERSION_DRIFT',
  /** A project effect dispatches multiple behaviours on a string action field. */
  EFFECT_ACTION_SWITCH: 'EFFECT_ACTION_SWITCH',
  /** A project effect or derive exceeds the 150 code-line granularity ceiling. */
  UNIT_TOO_LARGE: 'UNIT_TOO_LARGE',
  /**
   * A page or project fragment holds more nodes of its own than one default agent read returns. The
   * author moves a subtree into a fragment (`wrap-fragment` with `mode: 'extract'`).
   */
  TREE_TOO_LARGE: 'TREE_TOO_LARGE',
  /** A library or plugin part does not declare a non-empty `examples` / `editor.examples` array. */
  PART_EXAMPLE_MISSING: 'PART_EXAMPLE_MISSING',
  /**
   * A user-facing message catalog value or page prop contains implementation jargon, raw paths, or
   * untranslated English in zh copy.
   */
  UI_JARGON: 'UI_JARGON',
  /**
   * A project theme rule uses a descendant selector, `!important` override, or ad-hoc page-layout
   * class rule outside registered part variants.
   */
  THEME_RAW_CSS: 'THEME_RAW_CSS',
  /**
   * An app contains a hand-written client logic `.ts` module under `<appRoot>/src/` outside allowed
   * server/bootstrap infrastructure files.
   */
  APP_SRC_HANDWRITTEN_LOGIC: 'APP_SRC_HANDWRITTEN_LOGIC',
  /**
   * A metadata unit uses a hand-written `locale === 'zh' ? '...' : '...'` (or `'en'`) bilingual
   * text ternary instead of declaring keys in `messages/*.ts`.
   */
  LOCALE_TERNARY_TEXT: 'LOCALE_TERNARY_TEXT',
  /**
   * A page, fragment, or layout metadata node uses an inline `style` object for layout, color, or
   * spacing properties instead of layout parts and design tokens.
   */
  INLINE_STYLE_LAYOUT: 'INLINE_STYLE_LAYOUT',
  /** Tailwind CSS candidate scanning via `@tailwindcss/oxide` failed. */
  TAILWIND_SCAN_FAILED: 'TAILWIND_SCAN_FAILED',
  /** Programmatic Vite dev server refused to bind to a non-loopback host address. */
  DEV_SERVER_NON_LOOPBACK_HOST: 'DEV_SERVER_NON_LOOPBACK_HOST',
  /**
   * A dev host request or refresh named a project id the host has not discovered. Nothing is edited
   * or regenerated; the caller must pass a discovered `<org>/<name>` id, or omit the id to address
   * the default project.
   */
  DEV_PROJECT_NOT_FOUND: 'DEV_PROJECT_NOT_FOUND',
  /**
   * A store or derive binding has the wrong shape: a store binding without a string `select`, or a
   * key the binding kind does not define (for example the old `field` spelling). The graph reports
   * it as a problem so generation stops; the metadata must be rewritten to the current shape.
   */
  BINDING_INVALID: 'BINDING_INVALID',
  /**
   * A node `layout` layer (base or breakpoint) has an unknown key or a malformed value, such as a
   * cell below 1. The check reports it on that node, naming the key; the metadata must be fixed.
   */
  NODE_LAYOUT_INVALID: 'NODE_LAYOUT_INVALID',
  /**
   * Two children of the same `display: grid` container share a grid cell. The finding addresses one
   * region and relates the other; move or resize one of them.
   */
  LAYOUT_CELL_OVERLAP: 'LAYOUT_CELL_OVERLAP',
  /**
   * A grid child ends past the container's column count. The finding names the region and the
   * column count; shrink or move the region.
   */
  LAYOUT_CELL_OUT_OF_GRID: 'LAYOUT_CELL_OUT_OF_GRID',
  /**
   * The same slot placeholder appears twice in one layout tree, so page content would render twice.
   * The finding addresses the second region holding it; keep each slot in one region.
   */
  LAYOUT_SLOT_DUPLICATE: 'LAYOUT_SLOT_DUPLICATE',
  /**
   * `ejectProject` was given an output directory that exists and is not empty. Nothing is written;
   * the caller picks an empty or new directory, so an eject never overwrites files.
   */
  EJECT_OUT_NOT_EMPTY: 'EJECT_OUT_NOT_EMPTY',
  /**
   * A kept source file of an ejected project imports a relative path outside the output directory
   * (for example a workspace source link). The message lists each file and import; the output is
   * removed. Import the code through its package name, or move it into the project.
   */
  EJECT_IMPORT_OUTSIDE: 'EJECT_IMPORT_OUTSIDE',
  /**
   * The ejected code imports packages whose installed version cannot be found from the project, the
   * host package or the workspace. The message lists the package names; the output is removed.
   * Install the packages in the project and eject again.
   */
  EJECT_DEPENDENCY_UNRESOLVED: 'EJECT_DEPENDENCY_UNRESOLVED',
  /**
   * The modules generated for the ejected copy differ from a production generation of the original
   * project, so the export would not render the same pages. The message lists the modules; the
   * output is removed. This points to a generator that depends on the project location.
   */
  EJECT_OUTPUT_DIVERGED: 'EJECT_OUTPUT_DIVERGED',
  /**
   * The project's `tsconfig.json` is not valid JSON, so its `compilerOptions.paths` aliases cannot
   * be read and imports through them would resolve differently from the editor. Thrown by the
   * project scan; the parse error is on `cause`. Fix the file (comments and trailing commas are not
   * accepted) and scan again.
   */
  PROJECT_TSCONFIG_INVALID: 'PROJECT_TSCONFIG_INVALID'
} as const

/** Union of all host toolchain error code strings. */
export type HostErrorCode = keyof typeof HostErrorCode

/**
 * Constructs a native Error tagged with `HOST_ERROR_SOURCE` and `code`, preserving any original
 * `cause` so callers can inspect the underlying failure.
 */
export function createHostError(
  code: HostErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error instance with optional cause chain preserved. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: HOST_ERROR_SOURCE, code })
}
