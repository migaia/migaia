/** Stable messages for errors thrown by the part contract; tests may assert them as contract text. */
export const PartContractErrorText = {
  /** The top-level blueprint value is not an object with `id`, `version` and `root`. */
  blueprintShape: 'blueprint must be an object with string id, integer version and root node',
  /** A node is not an object with a string tag. */
  nodeShape: (path: string): string =>
    `blueprint node at ${path} must be an object with a string tag`,
  /** A node id or slot name uses characters outside the address alphabet. */
  nameInvalid: (name: string): string =>
    `name "${name}" must contain only letters, digits, underscore and hyphen`,
  /** An address string does not match the grammar. */
  addressInvalid: (address: string): string => `address "${address}" does not match the grammar`,
  /** Two nodes received the same address. */
  addressDuplicate: (address: string): string => `two blueprint nodes share address "${address}"`,
  /** A descriptor is not an object with a kind and an id. */
  descriptorShape: 'descriptor must be an object with string kind and id',
  /** A descriptor id lacks the `@major` suffix. */
  descriptorId: (id: string): string => `descriptor id "${id}" must have the form name@major`,
  /** A meta key lacks a namespace. */
  descriptorMeta: (key: string): string => `meta key "${key}" must be namespaced as ns.name`,
  /** A layout behaviour group breaks a structural rule; `reason` comes from `LayoutInvalidReason`. */
  layoutInvalid: (region: string, reason: string): string =>
    region === ''
      ? `layout is invalid: ${reason}`
      : `layout region "${region}" is invalid: ${reason}`,
  /** A descriptor kind is not known. */
  descriptorKind: (kind: string): string => `descriptor kind "${kind}" is not registered`,
  /** A schema yields no JSON Schema. */
  schemaNotSerializable: 'schema cannot be converted to JSON Schema and no jsonSchema was given',
  /** A schema transforms its value. */
  schemaTransforms: 'schema input and output differ; argument schemas must not transform',
  /** A value failed argument validation. */
  argsInvalid: 'arguments failed schema validation',
  /** A rule threw while checking. */
  ruleFailed: (rule: string): string => `rule ${rule} threw while checking`,
  /** An events record key has a malformed shorthand segment. */
  eventKey: (key: string, segment: string): string =>
    `event key "${key}" has invalid segment "${segment}"`,
  /** A modifier reference is not `name@major` or `{ id: name@major }`. */
  modifierRef: (path: string): string =>
    `modifier at ${path} must be "name@major" or { id: "name@major", args? }`,
  /** A fragment usage carries children, a template or facets other than props and slots. */
  fragmentUsage: (path: string): string =>
    `fragment usage at ${path} may only carry id, props and slots`,
  /** A fragment descriptor's subtree is malformed. */
  fragmentBody: (id: string): string =>
    `fragment ${id} must carry a node; $prop may not appear in id, tag or slot names; each $slot once`,
  /** A model descriptor breaks a structural rule; `reason` comes from `DataInvalidReason`. */
  modelInvalid: (id: string, reason: string): string => `model ${id} is invalid: ${reason}`,
  /** A part's resource or field behaviour group is malformed; `reason` from `DataInvalidReason`. */
  behaviorInvalid: (id: string, reason: string): string => `part ${id} is invalid: ${reason}`,
  /** A fragment expands into itself. */
  fragmentCycle: (id: string): string => `fragment ${id} expands into itself`,
  /** Fragment nesting is too deep. */
  fragmentTooDeep: (limit: number): string => `fragment expansion is nested deeper than ${limit}`,
  /** Fragment expansion produced too many nodes. */
  fragmentTooLarge: (limit: number): string =>
    `fragment expansion produced more than ${limit} nodes`,
  /** A node's `hooks` layer is not a list of `{ as, use, args? }` records. */
  hooksShape: (path: string): string =>
    `hooks at ${path} must be a list of { as, use, args? } with string as and use`,
  /** A subscription names a concurrency mode outside `SubscriptionConcurrency`. */
  concurrencyInvalid: (path: string): string =>
    `concurrency at ${path} must be parallel, exhaust, restart or queue`,
  /** A subscription's `transition` is not a hook name. */
  transitionInvalid: (path: string): string =>
    `transition at ${path} must name a react.transition@1 hook of this node or an ancestor`,
  /** A node `state` is not `{ reducer?: string, initial?: object }`. */
  stateShape: (path: string): string =>
    `state at ${path} must be { reducer?: string, initial?: object }`,
  /** A node `boundary` layer is not `{ fallback?: { fragment, props? }, resetOn?: [] }`. */
  boundaryShape: (path: string): string =>
    `boundary at ${path} must be { fallback?: { fragment: string, props?: object }, resetOn?: array }`,
  /** A template's virtual settings are malformed. */
  virtualInvalid: (path: string): string =>
    `template virtual settings at ${path} need a positive itemHeight and a non-negative integer overscan`,
  /** A descriptor budget is malformed. */
  budgetInvalid: 'descriptor budget size and render must be positive finite numbers',
  /** A JSON Patch carries an operation `applyPatch` does not support. */
  patchOpUnsupported: (index: number, op: string): string =>
    `patch operation ${index} uses unsupported op "${op}"; only add, remove, replace and move are allowed`,
  /** Snapshot bytes are not a valid version snapshot; `pointer` names the first problem. */
  snapshotInvalid: (pointer: string, reason: string): string =>
    `snapshot is invalid at ${pointer === '' ? '/' : pointer}: ${reason}`,
  /** A part descriptor declares command or resource dependencies; parts are primitives. */
  partDependency: (id: string): string =>
    `part ${id} must not declare reads, writes or part.command meta; compose with fragments`,
  /** A remote data definition is malformed; `reason` comes from `DataDefinitionInvalidReason`. */
  dataDefinitionInvalid: (id: string, reason: string): string =>
    `remote data definition ${id} is invalid: ${reason}`,
  /** A descriptor's `meta['part.i18n']` entry fails shape or message-name validation. */
  messageMetaInvalid: (id: string, metaKey: string, reason: string): string =>
    `descriptor ${id} has invalid ${metaKey} metadata: ${reason}`,
  /** A `kind: 'messages'` catalog descriptor fails id, locale or key validation. */
  messagesDescriptorInvalid: (id: string, reason: string): string =>
    `messages descriptor ${id} is invalid: ${reason}`
} as const

/**
 * Messages of `IDescriptor.editor` problems. Contract text: the key named in the message tells
 * authors which hint to fix; tests match it.
 */
export const EditorHintsText = {
  /** A hint key is unknown or its value has the wrong shape. */
  invalid: (id: string, key: string): string =>
    `descriptor ${id} has an invalid editor hint: ${key}`
} as const

/**
 * Issue message of `JsonStandardSchema.validate`, naming the first mismatching value path. Command
 * engines show it inside `COMMAND_INPUT_INVALID` details.
 */
export const JsonSchemaText = {
  /** The value at `path` does not match the schema. */
  mismatch: (path: string): string =>
    path === '' ? 'value does not match the schema' : `value at ${path} does not match the schema`
} as const

/**
 * Reasons appended to `PartContractErrorText.layoutInvalid`. They are contract text: tests and
 * tooling match them to tell layout structure problems apart.
 */
export const LayoutInvalidReason = {
  /** The group is not `{ direction, regions }` with at least one region. */
  shape: 'layout needs direction row or column and at least one region',
  /** A region is not an object with a valid name and a known landmark. */
  region: 'region needs a name in the address alphabet and a known landmark',
  /** `label` is not a string, or `resizable` / `scroll` are not booleans. */
  fieldType: 'label must be a string; resizable and scroll must be booleans',
  /** `collapseBelow` is not a number. */
  collapseBelow: 'collapseBelow must be a number of pixels',
  /** Two regions share a name. */
  duplicate: 'region name is used twice',
  /** The layout has no main region or more than one. */
  mainCount: 'layout needs exactly one main region',
  /** `size.default` is not a pixel number, `auto` or `<n>fr`, or min/max are not numbers. */
  size: 'size default must be pixels, auto or <n>fr; min and max must be numbers',
  /** A resizable region lacks a pixel default or min/max. */
  resizable: 'resizable region needs a pixel default with min and max',
  /** `min` is greater than `max`. */
  range: 'min is greater than max',
  /** The pixel default lies outside `[min, max]`. */
  defaultRange: 'default lies outside min and max',
  /** The main region declares `collapseBelow`. */
  mainCollapse: 'the main region cannot collapse',
  /** A collapsible region has no label for its toggle. */
  collapseLabel: 'a collapsible region needs a label',
  /** A landmark appears more than once and this region has no label. */
  landmarkLabel: 'a repeated landmark needs a label on each region',
  /**
   * `collapsible` is not a boolean, or a collapsible region lacks a label, is main or collapses
   * below.
   */
  collapsible:
    'collapsible must be a boolean; a collapsible region needs a label, cannot be main and cannot also set collapseBelow'
} as const

/**
 * Reasons appended to `modelInvalid` and `behaviorInvalid`. Contract text: tests and tooling match
 * them to tell data-layer structure problems apart.
 */
export const DataInvalidReason = {
  /** The model body is missing or its schema is not an object schema with properties. */
  modelSchema: 'schema must be an object schema with properties',
  /** `key` is empty or names a field outside the schema. */
  modelKey: 'key must list at least one field of the schema',
  /** A display hint names a field outside the schema or has a malformed value. */
  modelDisplay: 'display hints must name schema fields and use known formats',
  /** A relation lacks a target id, a cardinality or `via` fields of the schema. */
  modelRelation: 'relations need a target id, one or many, and via fields of the schema',
  /** `behavior.resource` lacks a prop or maps a status to an undeclared slot. */
  resource: 'resource behavior needs a prop and may map statuses only to declared slots',
  /** `behavior.field` lacks value/change, names an undeclared change event or an unknown read. */
  field: 'field behavior needs a value prop, a declared change event and a known read mode'
} as const

/**
 * Reasons appended to `PartContractErrorText.messageMetaInvalid`. Contract text: tests and tooling
 * match them to identify malformed `meta['part.i18n']` entries.
 */
export const MessageMetaInvalidReason = {
  /** Top-level `meta['part.i18n']` value is not a plain object. */
  notObject: 'value must be an object',
  /** Top-level `meta['part.i18n']` carries an unrecognized key. */
  unknownKey: (key: string): string => `unknown key "${key}"`,
  /** A text field value is not a valid `<namespace>:<key>` message name. */
  invalidMessageName: (field: string): string => `${field} must be a valid message name`,
  /** `examples` is not an array. */
  examplesNotArray: 'examples must be an array',
  /** A nested map (`regions`, `args`, or a text-pair entry) is not a plain object. */
  fieldNotObject: (label: string): string => `${label} must be an object`,
  /** A text-pair entry contains a key other than `title` or `description`. */
  fieldKeyNotAllowed: (label: string, key: string): string => `${label}.${key} is not allowed`
} as const

/**
 * Reasons appended to `PartContractErrorText.messagesDescriptorInvalid`. Contract text: tests and
 * tooling match them to diagnose malformed `kind: 'messages'` catalog descriptors.
 */
export const MessagesDescriptorInvalidReason = {
  /** Descriptor id does not match `messages.<namespace>@1` with a valid namespace. */
  idFormat: 'id must match messages.<namespace>@1',
  /** `default` locale tag is missing or empty. */
  defaultLocale: 'requires a non-empty default locale',
  /** `locales` is empty, has non-string/empty tags, or omits `default`. */
  locales: 'locales must be a non-empty string list containing default',
  /** `keys` is not an array of valid message keys. */
  keys: 'keys must be a list of valid message keys'
} as const
