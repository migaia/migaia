/**
 * Editor constant tables (material categories, drop targets, built-in kinds, node layers, editor
 * controls) and the structural check of `IDescriptor.editor`.
 */
import { parseBlueprint } from './blueprint.ts'
import { PartContractErrorCode } from './error-code.ts'
import { EditorHintsText } from './error-text.ts'
import { createPartContractError } from './errors.ts'
import { checkJsonValue } from './json-check.ts'
import { isRecord } from './record.ts'
import type { IDescriptor, IPartFacets } from './types.ts'

/**
 * Material categories of the editor palette. The first thirteen classify descriptors; `state`,
 * `asset` and `blueprint` are non-descriptor materials; `rule` is both.
 */
export const MaterialCategory = {
  layout: 'layout',
  component: 'component',
  chart: 'chart',
  graphics: 'graphics',
  fragment: 'fragment',
  resource: 'resource',
  model: 'model',
  derive: 'derive',
  effect: 'effect',
  enhancer: 'enhancer',
  'event-source': 'event-source',
  modifier: 'modifier',
  motion: 'motion',
  state: 'state',
  asset: 'asset',
  rule: 'rule',
  blueprint: 'blueprint'
} as const

/** One material category. */
export type MaterialCategory = keyof typeof MaterialCategory

/**
 * Where a material can be dropped: the page root, a node position, a prop binding, an event
 * handler, a new subscription, a subscription's modifiers, a motion trigger, or a prop with an
 * asset control.
 */
export const DropTarget = {
  root: 'root',
  node: 'node',
  'prop-binding': 'prop-binding',
  'event-handler': 'event-handler',
  'event-subscription': 'event-subscription',
  modifier: 'modifier',
  'motion-trigger': 'motion-trigger',
  'asset-prop': 'asset-prop'
} as const

/** One drop target. */
export type DropTarget = keyof typeof DropTarget

/** Drop targets per category; enhancers act through `targets` and are not dropped. */
export const CATEGORY_DROP_TARGETS: Readonly<Record<MaterialCategory, readonly DropTarget[]>> =
  Object.freeze({
    layout: Object.freeze(['root', 'node'] as const),
    component: Object.freeze(['node'] as const),
    chart: Object.freeze(['node'] as const),
    graphics: Object.freeze(['node'] as const),
    fragment: Object.freeze(['node'] as const),
    resource: Object.freeze(['prop-binding'] as const),
    model: Object.freeze([] as const),
    derive: Object.freeze(['prop-binding'] as const),
    effect: Object.freeze(['event-handler'] as const),
    enhancer: Object.freeze([] as const),
    'event-source': Object.freeze(['event-subscription'] as const),
    modifier: Object.freeze(['modifier'] as const),
    motion: Object.freeze(['motion-trigger'] as const),
    state: Object.freeze(['prop-binding'] as const),
    asset: Object.freeze(['asset-prop'] as const),
    rule: Object.freeze([] as const),
    blueprint: Object.freeze([] as const)
  })

/** The ten built-in descriptor kinds; other kinds come from the caller's kind table. */
export const BuiltinKind = {
  part: 'part',
  enhancer: 'enhancer',
  derive: 'derive',
  resource: 'resource',
  effect: 'effect',
  rule: 'rule',
  modifier: 'modifier',
  fragment: 'fragment',
  model: 'model',
  /** A `defineHook` definition: args, result, events, actions and deps of a React hook. */
  hook: 'hook',
  /** A `defineReducer` definition: the action table of a pure part-state reducer. */
  reducer: 'reducer',
  /** A `defineMessages` catalog definition: localized message keys for a namespace. */
  messages: 'messages'
} as const

/** One built-in kind. */
export type BuiltinKind = keyof typeof BuiltinKind

/** The eight facet layers of a node, one per `IPartFacets` key. */
export const FacetName = {
  props: 'props',
  attrs: 'attrs',
  aria: 'aria',
  data: 'data',
  style: 'style',
  slots: 'slots',
  events: 'events',
  motion: 'motion'
} as const satisfies Record<keyof IPartFacets, string>

/** One facet name. */
export type FacetName = keyof typeof FacetName

/**
 * Editable layers of a node: the eight facets plus `template`, `hooks` (the node's ordered hook
 * uses, `IPartNode.hooks`) and `boundary` (the node's error boundary, `IPartNode.boundary`).
 * Editors build one layer form per entry.
 */
export const NodeLayer = {
  ...FacetName,
  template: 'template',
  hooks: 'hooks',
  boundary: 'boundary'
} as const

/** One node layer. */
export type NodeLayer = keyof typeof NodeLayer

/** Editor controls a prop path may ask for. */
export const EditorControl = {
  text: 'text',
  multiline: 'multiline',
  number: 'number',
  toggle: 'toggle',
  select: 'select',
  color: 'color',
  length: 'length',
  code: 'code',
  json: 'json',
  resource: 'resource',
  'state-path': 'state-path',
  derive: 'derive',
  effect: 'effect',
  model: 'model',
  'motion-preset': 'motion-preset',
  icon: 'icon',
  url: 'url',
  asset: 'asset'
} as const

/** One editor control. */
export type EditorControl = keyof typeof EditorControl

/** Category of each non-part kind that maps to exactly one category; fixed size. */
const KIND_CATEGORY: Readonly<Record<string, MaterialCategory>> = {
  fragment: 'fragment',
  resource: 'resource',
  model: 'model',
  derive: 'derive',
  effect: 'effect',
  enhancer: 'enhancer',
  'event-source': 'event-source',
  modifier: 'modifier',
  'motion-preset': 'motion',
  rule: 'rule'
}

/** Categories a part may declare; four fixed values. */
const PART_CATEGORIES: ReadonlySet<string> = new Set(['layout', 'component', 'chart', 'graphics'])

/** Hint keys `validateDescriptor` accepts; thirteen fixed keys. */
const HINT_KEYS: ReadonlySet<string> = new Set([
  'variants',
  'order',
  'defaults',
  'result',
  'commands',
  'category',
  'subcategory',
  'icon',
  'keywords',
  'examples',
  'controls',
  'drop',
  'preview'
])

/** Icon name grammar. */
const ICON_PATTERN = /^[a-z0-9-]{1,40}$/

/** Fixed limits of editor hints. */
const HintLimit = {
  keywords: 16,
  word: 40,
  examples: 16,
  title: 120,
  description: 2000,
  accept: 16
} as const

/**
 * Category of a descriptor: `editor.category`, else `layout`/`component` for parts by whether they
 * have a layout behaviour, else the kind's category; `undefined` for kinds outside the table.
 */
export function materialCategoryOf(descriptor: IDescriptor): MaterialCategory | undefined {
  if (descriptor.editor?.category !== undefined) return descriptor.editor.category
  if (descriptor.kind === 'part')
    return descriptor.behavior?.layout === undefined ? 'component' : 'layout'
  return Object.hasOwn(KIND_CATEGORY, descriptor.kind) ? KIND_CATEGORY[descriptor.kind] : undefined
}

/** Throws `DESCRIPTOR_INVALID` naming the hint key; `cause` keeps a nested error. */
function hintInvalid(id: string, key: string, cause?: unknown): never {
  throw createPartContractError(
    PartContractErrorCode.descriptorInvalid,
    EditorHintsText.invalid(id, key),
    cause
  )
}

/** Number of Unicode code points of a string. */
function codePoints(text: string): number {
  /** Counted code points. */
  let count = 0
  for (const _ of text) count += 1
  return count
}

/** True for a string of `min..max` code points. */
function isText(value: unknown, min: number, max: number): boolean {
  if (typeof value !== 'string') return false
  /** Length in code points. */
  const length = codePoints(value)
  return length >= min && length <= max
}

/** True for an array of at most `max` strings of 1..`word` code points. */
function isWordList(value: unknown, max: number, word: number): boolean {
  return Array.isArray(value) && value.length <= max && value.every((item) => isText(item, 1, word))
}

/** True for an object whose values all pass `check`. */
function isRecordOf(value: unknown, check: (item: unknown) => boolean): boolean {
  return isRecord(value) && Object.values(value).every(check)
}

/** Checks the category against the descriptor kind. */
function checkCategory(descriptor: Record<string, unknown>, category: unknown): void {
  /** Descriptor id for messages. */
  const id = String(descriptor.id)
  if (typeof category !== 'string' || !Object.hasOwn(MaterialCategory, category))
    hintInvalid(id, 'category')
  /** Whether the category fits the kind. */
  const fits =
    descriptor.kind === 'part'
      ? PART_CATEGORIES.has(category)
      : KIND_CATEGORY[String(descriptor.kind)] === category
  if (!fits) hintInvalid(id, 'category')
}

/** Checks one control hint; `accept` is allowed only on asset controls. */
function checkControl(id: string, hint: unknown): void {
  if (
    !isRecord(hint) ||
    typeof hint.control !== 'string' ||
    !Object.hasOwn(EditorControl, hint.control)
  )
    hintInvalid(id, 'controls')
  if (hint.options !== undefined && !isWordList(hint.options, Number.MAX_SAFE_INTEGER, 1000))
    hintInvalid(id, 'controls')
  if (hint.language !== undefined && typeof hint.language !== 'string') hintInvalid(id, 'controls')
  for (const key of ['min', 'max', 'step'])
    if (hint[key] !== undefined && typeof hint[key] !== 'number') hintInvalid(id, 'controls')
  if (hint.accept === undefined) return
  if (hint.control !== 'asset' || !isWordList(hint.accept, HintLimit.accept, 200))
    hintInvalid(id, 'controls')
}

/** Checks control paths against `args.properties` and each control hint. */
function checkControls(descriptor: Record<string, unknown>, controls: unknown): void {
  /** Descriptor id for messages. */
  const id = String(descriptor.id)
  if (!isRecord(controls)) hintInvalid(id, 'controls')
  /** Declared top-level properties, when the descriptor has an args schema with properties. */
  const properties =
    isRecord(descriptor.args) && isRecord(descriptor.args.properties)
      ? descriptor.args.properties
      : undefined
  for (const [path, hint] of Object.entries(controls)) {
    if (properties !== undefined && !Object.hasOwn(properties, path.split('.')[0] as string))
      hintInvalid(id, `controls.${path}`)
    checkControl(id, hint)
  }
}

/** Checks drop constraints. */
function checkDrop(id: string, drop: unknown): void {
  if (
    !isRecord(drop) ||
    (drop.root !== undefined && drop.root !== 'only' && drop.root !== 'never') ||
    (drop.parents !== undefined && !isWordList(drop.parents, 1000, 1000)) ||
    (drop.slots !== undefined && !isWordList(drop.slots, 1000, 1000)) ||
    (drop.children !== undefined && typeof drop.children !== 'boolean')
  )
    hintInvalid(id, 'drop')
}

/**
 * Parses a JSON copy of a node tree with `parseBlueprint` (which freezes its input, so the
 * descriptor's own tree stays untouched); its failure stays on `cause`.
 */
function checkNodeTree(id: string, key: string, node: unknown): void {
  try {
    parseBlueprint({ id, version: 1, root: JSON.parse(JSON.stringify(node ?? null)) as unknown })
  } catch (cause) {
    hintInvalid(id, key, cause)
  }
}

/** Checks one example: title, description and the node or usage the kind needs. */
function checkExample(descriptor: Record<string, unknown>, example: unknown, index: number): void {
  /** Descriptor id for messages. */
  const id = String(descriptor.id)
  /** Key named in messages. */
  const key = `examples.${index}`
  if (!isRecord(example) || !isText(example.title, 1, HintLimit.title)) hintInvalid(id, key)
  if (example.description !== undefined && !isText(example.description, 0, HintLimit.description))
    hintInvalid(id, key)
  /** Whether the kind's examples are node trees. */
  const usesNode = descriptor.kind === 'part' || descriptor.kind === 'fragment'
  if (!usesNode) {
    if (example.node !== undefined || example.usage === undefined) hintInvalid(id, key)
    return
  }
  if (example.usage !== undefined || !isRecord(example.node) || example.node.tag !== id)
    hintInvalid(id, key)
  checkNodeTree(id, key, example.node)
  if (descriptor.kind !== 'part' || !isRecord(descriptor.args)) return
  /** Props of the example node. */
  const props = isRecord(example.node.facets) ? (example.node.facets.props ?? {}) : {}
  /** First mismatch of the props against the args schema. */
  const mismatch = checkJsonValue(descriptor.args, props)
  if (mismatch !== undefined) hintInvalid(id, `${key} ${mismatch.path}`)
}

/** Checks the example list; the work is linear in the examples' total size. */
function checkExamples(descriptor: Record<string, unknown>, examples: unknown): void {
  if (!Array.isArray(examples) || examples.length > HintLimit.examples)
    hintInvalid(String(descriptor.id), 'examples')
  examples.forEach((example, index) => checkExample(descriptor, example, index))
}

/** Checks the simple-valued hint keys (everything except category, controls, drop, examples). */
function checkPlainHint(id: string, key: string, value: unknown): void {
  /** Whether the value has the key's shape. */
  const ok =
    key === 'variants'
      ? isRecordOf(value, (item) => isWordList(item, Number.MAX_SAFE_INTEGER, 1000))
      : key === 'order'
        ? isWordList(value, Number.MAX_SAFE_INTEGER, 1000)
        : key === 'defaults' || key === 'result'
          ? isRecord(value)
          : key === 'commands'
            ? isRecordOf(value, isRecord)
            : key === 'subcategory'
              ? isText(value, 1, HintLimit.word)
              : key === 'icon'
                ? typeof value === 'string' && ICON_PATTERN.test(value)
                : isWordList(value, HintLimit.keywords, HintLimit.word)
  if (!ok) hintInvalid(id, key)
}

/**
 * Checks `descriptor.editor`: an object with only the thirteen hint keys, each of its shape. Throws
 * `DESCRIPTOR_INVALID` at the first problem, naming the key.
 */
export function checkEditorHints(descriptor: Record<string, unknown>): void {
  /** Hints under check. */
  const editor = descriptor.editor
  /** Descriptor id for messages. */
  const id = String(descriptor.id)
  if (!isRecord(editor)) hintInvalid(id, 'editor')
  for (const [key, value] of Object.entries(editor)) {
    if (!HINT_KEYS.has(key)) hintInvalid(id, key)
    if (key === 'category') checkCategory(descriptor, value)
    else if (key === 'controls') checkControls(descriptor, value)
    else if (key === 'drop') checkDrop(id, value)
    else if (key === 'examples') checkExamples(descriptor, value)
    else if (key === 'preview') checkNodeTree(id, key, value)
    else checkPlainHint(id, key, value)
  }
}
