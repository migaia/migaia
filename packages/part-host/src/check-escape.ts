/**
 * Strict escape-leaf checks (`partom check --strict`): every part with a hand-written component is
 * a leaf that declares why metadata cannot express it, composes nothing, keeps no business state,
 * runs no side effect, stays small, renders no literal text, and declares its events and prop
 * examples. Patterns that metadata can express are reported with their metadata form. Pass-through
 * parts and fragments are reported. Generator-gap exemptions come from `part.exemptions.json`.
 */
import { defaultRulesOf } from './define.ts'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { parseSync } from 'oxc-parser'
import type { IFinding } from './check.ts'
import {
  checkPartFetchesAst,
  isUserFacingLiteral,
  USER_FACING_ATTRS
} from './check-metadata-discipline.ts'
import { PartEscapeKind, type IPartEscape } from './define.ts'
import { hasMeaningfulExamples } from './check-metadata-discipline.ts'
import { HostErrorCode } from './error-code.ts'
import { resolveProjectAlias, type IProjectAliases } from './project-aliases.ts'
import type { IFragmentUnit, IPageNode, IProject, IUnit } from './scan.ts'
import { hostErrorText } from './text.ts'

/** Line bound of one part folder (all its `.ts`/`.tsx` files). */
export const MAX_LEAF_FOLDER_LINES = 150

/** Line bound of one function inside a part. */
export const MAX_LEAF_FUNCTION_LINES = 80

/** Ledger file holding generator-gap exemptions, at the project root. */
export const EXEMPTION_LEDGER_FILE = 'part.exemptions.json'

/**
 * Metadata forms a finding can point to: `when` (prop conditional), `template` (list), `on` (event
 * chain), `fragment` (static composition), `states` (class or style branch on a prop).
 */
export const MetadataForm = {
  when: 'when',
  template: 'template',
  on: 'on',
  fragment: 'fragment',
  states: 'states'
} as const

export type MetadataForm = keyof typeof MetadataForm

/** Command name of a `fix` that names a metadata form; it is advice, not an executable edit. */
const USE_METADATA_COMMAND = 'use-metadata'

/** Hooks that hold component state. */
const STATE_HOOKS: ReadonlySet<string> = new Set(['useState', 'useReducer'])

/** Globals whose calls inside an event handler are side effects that belong in an `on` chain. */
const SIDE_EFFECT_GLOBALS: ReadonlySet<string> = new Set([
  'localStorage',
  'sessionStorage',
  'location',
  'history',
  'navigator',
  'indexedDB',
  'caches',
  'fetch'
])

/** JSX attributes whose value branches are style branches (`states` / `responsive`). */
const STYLE_ATTRS: ReadonlySet<string> = new Set(['className', 'class', 'style'])

/** Callback prop names: `on` followed by an upper-case letter. */
const CALLBACK_PROP = /^on[A-Z]/

/** Folder names that hold side-effect units a part must not import. */
const SIDE_EFFECT_FOLDERS: readonly string[] = [`${sep}stores${sep}`, `${sep}resources${sep}`]

/** Parser options: parentheses are dropped, so `(<x/>)` is the JSX element itself. */
const PARSE_OPTIONS = { preserveParens: false } as const

/** AST node as plain record. */
type INode = Record<string, unknown>

/** Flags passed down the walk: inside a `.map` callback, inside a JSX event handler. */
type IWalkContext = { readonly inMap: boolean; readonly inHandler: boolean }

/** Context at the top of a file. */
const TOP: IWalkContext = { inMap: false, inHandler: false }

/** Ledger entry as written in `part.exemptions.json`. */
type ILedgerEntry = {
  readonly gap?: unknown
  readonly part?: unknown
  readonly code?: unknown
  readonly test?: unknown
}

/** Parsed `part.exemptions.json`. */
type ILedger = { readonly budget?: unknown; readonly entries?: unknown }

/**
 * Facts gathered from one part's files in one walk each: props naming, transient names, and what
 * was found. Owned by `checkEscapeLeaf`; every walk step writes into it.
 */
class LeafScan {
  /** Identifier holding the component's props (`props` by default). */
  readonly propsName: string
  /** Local names destructured from the props parameter, mapped to their prop keys. */
  readonly propLocals: ReadonlyMap<string, string>
  /** State names the escape declares as UI-only. */
  readonly transient: ReadonlySet<string>
  /** Metadata forms found, each reported once. */
  readonly forms = new Set<MetadataForm>()
  /** State names not listed as transient. */
  readonly businessState: string[] = []
  /** Callback prop names used (`onX`) and whether one call passes a value. */
  readonly callbacks = new Map<string, boolean>()
  /** True when a list is mapped to JSX. */
  mapsList = false
  /** True when literal user-facing text is rendered. */
  literalText = false
  /** Longest function, in lines. */
  longestFunction = 0
  /** Line starts of the file being walked. */
  #lineStarts: readonly number[] = [0]

  /** Creates the scan for a component whose props are `propsName` or the destructured `locals`. */
  constructor(
    propsName: string,
    locals: ReadonlyMap<string, string>,
    transient: ReadonlySet<string>
  ) {
    this.propsName = propsName
    this.propLocals = locals
    this.transient = transient
  }

  /** Starts a new file: indexes its line starts once, so line lookups are O(log n). */
  startFile(source: string): void {
    /** Offsets that begin a line. */
    const starts = [0]
    for (let i = 0; i < source.length; i += 1) if (source.charCodeAt(i) === 10) starts.push(i + 1)
    this.#lineStarts = starts
  }

  /** 1-based line of `offset` in the current file. */
  lineOf(offset: number): number {
    /** Binary search bounds over line starts. */
    let low = 0
    let high = this.#lineStarts.length - 1
    while (low < high) {
      /** Middle line index, rounded up. */
      const mid = (low + high + 1) >> 1
      if ((this.#lineStarts[mid] ?? 0) <= offset) low = mid
      else high = mid - 1
    }
    return low + 1
  }

  /** Prop key `name` refers to when it is the props object member or a destructured local. */
  propKeyOf(node: INode): string | undefined {
    if (node.type === 'Identifier') return this.propLocals.get(String(node.name))
    if (node.type !== 'MemberExpression' || node.computed === true) return undefined
    /** Member object. */
    const object = node.object as INode | undefined
    /** Member property. */
    const property = node.property as INode | undefined
    if (object?.type !== 'Identifier' || object.name !== this.propsName) return undefined
    return property?.type === 'Identifier' ? String(property.name) : undefined
  }
}

/** Reads the escape declaration of `unit`, or `undefined` when it has none. */
function escapeOf(unit: IUnit): IPartEscape | undefined {
  return unit.config.kind === 'part' ? unit.config.escape : undefined
}

/** Reason the escape declaration of `unit` is invalid, or `undefined` when it is valid. */
function escapeProblem(escape: IPartEscape | undefined): string | undefined {
  if (escape === undefined) return 'has no escape declaration'
  if (typeof escape.reason !== 'string' || escape.reason.trim() === '')
    return 'has an empty escape reason'
  if (!Object.hasOwn(PartEscapeKind, escape.kind)) return `has escape kind "${String(escape.kind)}"`
  return undefined
}

/** Source files (`.ts`, `.tsx`) of a part: its folder when the entry is an `index` file. */
function leafFiles(entry: string): readonly string[] {
  if (!basename(entry).startsWith('index.')) return [entry]
  return collectSourceFiles(dirname(entry), [])
}

/** Appends `.ts`/`.tsx` files under `dir` to `out`, recursively. */
function collectSourceFiles(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    /** Absolute path of the entry. */
    const path = join(dir, name)
    if (statSync(path).isDirectory()) collectSourceFiles(path, out)
    else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(path)
  }
  return out
}

/** Finds the component function named `component` among the top-level statements of `program`. */
function findComponent(program: INode, component: string): INode | undefined {
  for (const raw of (program.body as INode[] | undefined) ?? []) {
    /** Statement without its `export` wrapper. */
    const statement = (raw.declaration as INode | undefined) ?? raw
    if (
      statement.type === 'FunctionDeclaration' &&
      (statement.id as INode | null)?.name === component
    )
      return statement
    if (statement.type !== 'VariableDeclaration') continue
    for (const declarator of (statement.declarations as INode[] | undefined) ?? []) {
      if ((declarator.id as INode | undefined)?.name === component)
        return unwrapComponentInit(declarator.init as INode | undefined)
    }
  }
  return undefined
}

/** The function inside a component initializer (`() => ...`, `memo(fn)`, `forwardRef(fn)`). */
function unwrapComponentInit(init: INode | undefined): INode | undefined {
  if (init === undefined) return undefined
  if (init.type === 'CallExpression') return (init.arguments as INode[] | undefined)?.[0]
  return init
}

/** Props identifier and destructured locals of `component`'s first parameter. */
function propsNaming(component: INode | undefined): {
  readonly name: string
  readonly locals: Map<string, string>
} {
  /** Destructured local name to prop key. */
  const locals = new Map<string, string>()
  /** First parameter of the component. */
  const param = (component?.params as INode[] | undefined)?.[0]
  if (param?.type === 'Identifier') return { name: String(param.name), locals }
  if (param?.type !== 'ObjectPattern') return { name: 'props', locals }
  for (const property of (param.properties as INode[] | undefined) ?? []) {
    /** Destructured key. */
    const key = property.key as INode | undefined
    /** Local binding (`value` of the property, unwrapping a default). */
    const value = property.value as INode | undefined
    /** Bound identifier. */
    const local = value?.type === 'AssignmentPattern' ? (value.left as INode) : value
    if (key?.type === 'Identifier' && local?.type === 'Identifier')
      locals.set(String(local.name), String(key.name))
  }
  return { name: 'props', locals }
}

/** True when `node` is a JSX element or fragment. */
function isJsx(node: unknown): boolean {
  /** Node type. */
  const type = (node as INode | null)?.type
  return type === 'JSXElement' || type === 'JSXFragment'
}

/** True when the expression `node` reads a prop and no transient name. */
function readsPropOnly(node: unknown, scan: LeafScan): boolean {
  /** Accumulator: [reads a prop, reads a transient name]. */
  const seen = { prop: false, transient: false }
  markReads(node, scan, seen)
  return seen.prop && !seen.transient
}

/** Marks in `seen` whether `node` reads a prop or a transient name. */
function markReads(
  node: unknown,
  scan: LeafScan,
  seen: { prop: boolean; transient: boolean }
): void {
  if (node === null || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const item of node) markReads(item, scan, seen)
    return
  }
  /** Node record. */
  const record = node as INode
  if (scan.propKeyOf(record) !== undefined) seen.prop = true
  if (record.type === 'Identifier') {
    if (record.name === scan.propsName) seen.prop = true
    if (scan.transient.has(String(record.name))) seen.transient = true
  }
  for (const [key, value] of Object.entries(record))
    if (key !== 'type') markReads(value, scan, seen)
}

/** Root identifier of a callee chain (`localStorage` in `localStorage.setItem`). */
function calleeRoot(callee: INode | undefined): string | undefined {
  /** Current link of the chain. */
  let current = callee
  while (current?.type === 'MemberExpression') current = current.object as INode | undefined
  return current?.type === 'Identifier' ? String(current.name) : undefined
}

/** Walks a JSX attribute: handlers, style branches and literal text. Returns whether it is dynamic. */
function walkAttribute(attribute: INode, ctx: IWalkContext, scan: LeafScan): boolean {
  if (attribute.type === 'JSXSpreadAttribute') {
    walk(attribute.argument, ctx, scan)
    return true
  }
  /** Attribute name. */
  const name = String((attribute.name as INode | undefined)?.name ?? '')
  /** Attribute value. */
  const value = attribute.value as INode | null | undefined
  if (value?.type === 'Literal' && typeof value.value === 'string') {
    if (USER_FACING_ATTRS.has(name) && isUserFacingLiteral(value.value)) scan.literalText = true
    return false
  }
  if (value?.type !== 'JSXExpressionContainer') return false
  /** Attribute expression. */
  const expression = value.expression as INode
  if (STYLE_ATTRS.has(name) && hasPropBranch(expression, scan)) scan.forms.add(MetadataForm.states)
  if (USER_FACING_ATTRS.has(name) && templateHasText(expression)) scan.literalText = true
  walk(expression, CALLBACK_PROP.test(name) ? { ...ctx, inHandler: true } : ctx, scan)
  return true
}

/**
 * True when `expression` is a template literal whose fixed parts hold user-facing text, directly or
 * as a branch of `??`, `||`, `&&` or `?:`.
 */
function templateHasText(expression: INode): boolean {
  if (expression.type === 'LogicalExpression')
    return templateHasText(expression.left as INode) || templateHasText(expression.right as INode)
  if (expression.type === 'ConditionalExpression')
    return (
      templateHasText(expression.consequent as INode) ||
      templateHasText(expression.alternate as INode)
    )
  if (expression.type !== 'TemplateLiteral') return false
  /** Fixed parts of the template. */
  const quasis = (expression.quasis as INode[] | undefined) ?? []
  return quasis.some((quasi) =>
    isUserFacingLiteral(String((quasi.value as INode | undefined)?.cooked ?? ''))
  )
}

/** True when `expression` holds a conditional whose test reads a prop and no transient name. */
function hasPropBranch(expression: INode, scan: LeafScan): boolean {
  if (expression.type === 'ConditionalExpression') return readsPropOnly(expression.test, scan)
  // `a ?? b` and `a || b` merge a default; only `a && b` switches a value on.
  if (expression.type === 'LogicalExpression' && expression.operator === '&&')
    return readsPropOnly(expression.left, scan)
  if (expression.type === 'TemplateLiteral')
    return ((expression.expressions as INode[] | undefined) ?? []).some((part) =>
      hasPropBranch(part, scan)
    )
  return false
}

/** Walks a JSX element; reports static compositions. Returns whether its subtree is dynamic. */
function walkJsx(node: INode, ctx: IWalkContext, scan: LeafScan): boolean {
  if (ctx.inMap) scan.mapsList = true
  /** True once an expression or spread appears in this subtree. */
  let dynamic = false
  /** Opening element (absent on fragments). */
  const opening = node.openingElement as INode | undefined
  for (const attribute of (opening?.attributes as INode[] | undefined) ?? [])
    dynamic = walkAttribute(attribute, ctx, scan) || dynamic
  /** Child elements counted for the static-composition rule. */
  let elementChildren = 0
  for (const child of (node.children as INode[] | undefined) ?? []) {
    if (isJsx(child)) elementChildren += 1
    dynamic = walk(child, ctx, scan) || dynamic
  }
  if (!dynamic && elementChildren >= 2) scan.forms.add(MetadataForm.fragment)
  return dynamic
}

/** Walks a JSX expression container: prop conditionals become `when`. Always dynamic. */
function walkContainer(node: INode, ctx: IWalkContext, scan: LeafScan): boolean {
  /** Contained expression. */
  const expression = node.expression as INode
  /** True for `cond && <x/>` or `cond ? <x/> : ...`. */
  const rendersBranch =
    (expression.type === 'LogicalExpression' && isJsx(expression.right)) ||
    (expression.type === 'ConditionalExpression' &&
      (isJsx(expression.consequent) || isJsx(expression.alternate)))
  if (rendersBranch && hasPropBranch(expression, scan)) scan.forms.add(MetadataForm.when)
  walk(expression, ctx, scan)
  return true
}

/** Walks a call: `.map` callbacks, callback props, handler side effects. */
function walkCall(node: INode, ctx: IWalkContext, scan: LeafScan): void {
  /** Called expression, unwrapping optional chains. */
  const callee = node.callee as INode
  /** Call arguments. */
  const args = (node.arguments as INode[] | undefined) ?? []
  /** Prop key of the callee when it is a callback prop. */
  const callbackKey = scan.propKeyOf(callee)
  if (callbackKey !== undefined && CALLBACK_PROP.test(callbackKey))
    scan.callbacks.set(callbackKey, (scan.callbacks.get(callbackKey) ?? false) || args.length > 0)
  if (ctx.inHandler && SIDE_EFFECT_GLOBALS.has(calleeRoot(callee) ?? ''))
    scan.forms.add(MetadataForm.on)
  /** True for `list.map(callback)`. */
  const isMap =
    callee.type === 'MemberExpression' && (callee.property as INode | undefined)?.name === 'map'
  walk(callee, ctx, scan)
  for (const [index, arg] of args.entries())
    walk(arg, isMap && index === 0 ? { ...ctx, inMap: true } : ctx, scan)
}

/** Records the state names of `const [name, set] = useState(...)` not listed as transient. */
function recordState(declarator: INode, scan: LeafScan): void {
  /** Initializer call. */
  const init = declarator.init as INode | undefined
  if (init?.type !== 'CallExpression') return
  /** Hook name, plain or as `React.useState`. */
  const callee = init.callee as INode
  /** Called hook name. */
  const hook =
    callee.type === 'Identifier'
      ? String(callee.name)
      : String((callee.property as INode | undefined)?.name ?? '')
  if (!STATE_HOOKS.has(hook)) return
  /** Destructured `[value, setter]`. */
  const id = declarator.id as INode
  /** State value binding. */
  const first = id.type === 'ArrayPattern' ? (id.elements as INode[])[0] : id
  /** State name. */
  const name = first?.type === 'Identifier' ? String(first.name) : hook
  if (!scan.transient.has(name)) scan.businessState.push(name)
}

/**
 * Walks `node` once, recording what `scan` collects. Returns whether the subtree holds a JSX
 * expression or spread (for the static-composition rule).
 */
function walk(node: unknown, ctx: IWalkContext, scan: LeafScan): boolean {
  if (node === null || typeof node !== 'object') return false
  if (Array.isArray(node)) {
    /** True once one item is dynamic. */
    let dynamic = false
    for (const item of node) dynamic = walk(item, ctx, scan) || dynamic
    return dynamic
  }
  /** Node record. */
  const record = node as INode
  switch (record.type) {
    case 'JSXElement':
    case 'JSXFragment':
      return walkJsx(record, ctx, scan)
    case 'JSXExpressionContainer':
      return walkContainer(record, ctx, scan)
    case 'JSXText':
      if (isUserFacingLiteral(String(record.value))) scan.literalText = true
      return false
    case 'CallExpression':
      walkCall(record, ctx, scan)
      return false
    case 'VariableDeclarator':
      recordState(record, scan)
      break
    case 'MemberExpression':
    case 'Identifier':
      recordCallbackRead(record, scan)
      break
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      recordFunctionSize(record, scan)
      break
    default:
      break
  }
  /** True once one child is dynamic. */
  let dynamic = false
  for (const [key, value] of Object.entries(record))
    if (key !== 'type') dynamic = walk(value, ctx, scan) || dynamic
  return dynamic
}

/** Records a callback prop read without a call (passed on as a handler). */
function recordCallbackRead(node: INode, scan: LeafScan): void {
  /** Prop key read. */
  const key = scan.propKeyOf(node)
  if (key !== undefined && CALLBACK_PROP.test(key) && !scan.callbacks.has(key))
    scan.callbacks.set(key, false)
}

/** Records the line span of a function. */
function recordFunctionSize(node: INode, scan: LeafScan): void {
  /** Lines from the function's first to last line. */
  const lines = scan.lineOf(Number(node.end)) - scan.lineOf(Number(node.start)) + 1
  if (lines > scan.longestFunction) scan.longestFunction = lines
}

/** Event name of callback prop `onX` (`x`). */
function eventOf(callbackKey: string): string {
  return callbackKey.charAt(2).toLowerCase() + callbackKey.slice(3)
}

/**
 * Value imports of `program` resolved against `file`, as absolute paths: relative imports and
 * imports a project tsconfig alias (`aliases`) maps to a file.
 */
function relativeImports(
  program: INode,
  file: string,
  aliases: IProjectAliases | undefined
): readonly string[] {
  /** Resolved import paths. */
  const out: string[] = []
  for (const statement of (program.body as INode[] | undefined) ?? []) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue
    /** Import specifier. */
    const spec = String((statement.source as INode).value)
    /** File a project alias maps the specifier to. */
    const aliased = resolveProjectAlias(aliases, spec)
    if (aliased !== undefined) out.push(aliased)
    else if (spec.startsWith('.')) out.push(resolve(dirname(file), spec))
  }
  return out
}

/** True when the component `component` only renders one component with the props spread. */
function isPassThroughPart(component: INode | undefined, propsName: string): boolean {
  /** Function body. */
  const body = component?.body as INode | undefined
  /** Returned expression. */
  const returned =
    body?.type === 'BlockStatement'
      ? (body.body as INode[]).length === 1 && (body.body as INode[])[0]?.type === 'ReturnStatement'
        ? ((body.body as INode[])[0]?.argument as INode | undefined)
        : undefined
      : body
  if (returned?.type !== 'JSXElement') return false
  /** Opening element. */
  const opening = returned.openingElement as INode
  /** Attributes of the rendered component. */
  const attributes = (opening.attributes as INode[] | undefined) ?? []
  /** Spread argument. */
  const spread = attributes[0]?.argument as INode | undefined
  return (
    /^[A-Z]/.test(String((opening.name as INode | undefined)?.name ?? '')) &&
    attributes.length === 1 &&
    attributes[0]?.type === 'JSXSpreadAttribute' &&
    spread?.type === 'Identifier' &&
    spread.name === propsName &&
    ((returned.children as INode[] | undefined) ?? []).length === 0
  )
}

/** Pushes one finding for part `unit`. */
function report(
  findings: IFinding[],
  unit: IUnit,
  code: string,
  message: string,
  form?: MetadataForm
): void {
  findings.push({
    level: 'error',
    path: unit.path,
    code,
    address: `part:${unit.id}`,
    message: `[${code}] ${message}`,
    ...(form === undefined ? {} : { fix: { command: USE_METADATA_COMMAND, payload: { form } } })
  })
}

/** Checks the import list of one part file: other parts, stores and resources. */
function checkImports(
  unit: IUnit,
  imports: readonly string[],
  partFolder: string,
  findings: IFinding[]
): void {
  /** Folder that holds every part folder of the unit's source. */
  const partsRoot = dirname(partFolder)
  for (const path of imports) {
    /** True when the import enters a sibling part folder. */
    const entersPart =
      path.startsWith(partsRoot + sep) &&
      !path.startsWith(partFolder + sep) &&
      path !== partFolder &&
      basename(partsRoot) === 'parts'
    if (entersPart)
      report(
        findings,
        unit,
        HostErrorCode.PART_COMPOSES_PART,
        hostErrorText.partComposesPart(
          unit.id,
          path.slice(partsRoot.length + 1).split(sep)[0] ?? ''
        )
      )
    if (SIDE_EFFECT_FOLDERS.some((folder) => path.includes(folder)))
      report(
        findings,
        unit,
        HostErrorCode.PART_SIDE_EFFECT,
        hostErrorText.partSideEffect(unit.id, basename(path))
      )
  }
}

/** Reports the facts of a finished scan. */
function reportScan(
  unit: IUnit,
  scan: LeafScan,
  kind: string | undefined,
  findings: IFinding[]
): void {
  if (scan.mapsList && kind !== PartEscapeKind['native-render'])
    report(
      findings,
      unit,
      HostErrorCode.PART_MAPS_LIST,
      hostErrorText.partMapsList(unit.id),
      'template'
    )
  for (const name of scan.businessState)
    report(
      findings,
      unit,
      HostErrorCode.PART_BUSINESS_STATE,
      hostErrorText.partBusinessState(unit.id, name)
    )
  if (scan.longestFunction > MAX_LEAF_FUNCTION_LINES)
    report(
      findings,
      unit,
      HostErrorCode.PART_LEAF_TOO_LARGE,
      hostErrorText.partLeafTooLarge(
        unit.id,
        'function',
        scan.longestFunction,
        MAX_LEAF_FUNCTION_LINES
      )
    )
  if (scan.literalText)
    report(
      findings,
      unit,
      HostErrorCode.PART_LITERAL_TEXT,
      hostErrorText.partLiteralTextInLeaf(unit.id)
    )
  for (const form of scan.forms)
    report(
      findings,
      unit,
      HostErrorCode.PART_METADATA_PATTERN,
      hostErrorText.partMetadataPattern(unit.id, PATTERN_NAMES[form], form),
      form
    )
  reportEvents(unit, scan, findings)
}

/** Human name of the pattern behind each metadata form. */
const PATTERN_NAMES: Readonly<Record<MetadataForm, string>> = {
  when: 'a conditional on a prop',
  template: 'a list mapped to JSX',
  on: 'an event handler with a side effect',
  fragment: 'a static composition',
  states: 'a class or style branch on a prop'
}

/** Reports callback props that are not declared events, or emit a value without a payload. */
function reportEvents(unit: IUnit, scan: LeafScan, findings: IFinding[]): void {
  if (unit.config.kind !== 'part') return
  /** Declared events. */
  const events = new Set(unit.config.events)
  /** Declared payloads. */
  const payloads = unit.config.eventPayloads ?? {}
  for (const [key, emitsValue] of scan.callbacks) {
    /** Event name of the callback. */
    const event = eventOf(key)
    if (!events.has(event))
      report(
        findings,
        unit,
        HostErrorCode.PART_EVENT_UNDECLARED,
        hostErrorText.partEventUndeclared(unit.id, event, 'is not declared')
      )
    else if (emitsValue && !Object.hasOwn(payloads, event))
      report(
        findings,
        unit,
        HostErrorCode.PART_EVENT_UNDECLARED,
        hostErrorText.partEventUndeclared(unit.id, event, 'emits a value without a payload')
      )
  }
}

/**
 * Reports declared props that no example covers, when the part has examples. A library or plugin
 * part whose examples set only placeholder props is already reported by the library example rule,
 * so it is not reported twice.
 */
function reportExampleCoverage(unit: IUnit, findings: IFinding[]): void {
  if (unit.config.kind !== 'part') return
  /** Example records of the part. */
  const examples = [...(unit.config.examples ?? []), ...(unit.config.editor?.examples ?? [])]
  if (examples.length === 0) return
  if (
    (unit.origin === 'library' || unit.origin === 'plugin') &&
    !hasMeaningfulExamples(unit.config.examples, unit.config.props) &&
    !hasMeaningfulExamples(unit.config.editor?.examples, unit.config.props)
  )
    return
  /** Prop keys some example sets. */
  const covered = new Set<string>()
  for (const example of examples) for (const key of Object.keys(example)) covered.add(key)
  /** Props without an example; one that follows a rules unit shows its values there. */
  const missing = Object.entries(unit.config.props)
    .filter(([key, spec]) => !covered.has(key) && defaultRulesOf(spec) === undefined)
    .map(([key]) => key)
  if (missing.length > 0)
    report(
      findings,
      unit,
      HostErrorCode.PART_EXAMPLE_MISSING,
      hostErrorText.partPropsWithoutExample(unit.id, missing.join(', '))
    )
}

/** Total lines of `files` (each counted as `split('\n').length`). */
function folderLines(files: readonly string[]): number {
  /** Running total. */
  let total = 0
  for (const file of files) total += readFileSync(file, 'utf8').split('\n').length
  return total
}

/** Checks one hand-written part; imports through the project path `aliases` are followed. */
function checkEscapeLeaf(
  unit: IUnit,
  aliases: IProjectAliases | undefined,
  findings: IFinding[]
): void {
  if (unit.config.kind !== 'part') return
  /** Escape declaration. */
  const escape = escapeOf(unit)
  /** Problem with it. */
  const problem = escapeProblem(escape)
  if (problem !== undefined)
    report(
      findings,
      unit,
      HostErrorCode.PART_ESCAPE_MISSING,
      hostErrorText.partEscapeMissing(unit.id, problem)
    )
  /** Files of the part. */
  const files = leafFiles(unit.file)
  /** Lines of the part folder. */
  const lines = folderLines(files)
  if (lines > MAX_LEAF_FOLDER_LINES)
    report(
      findings,
      unit,
      HostErrorCode.PART_LEAF_TOO_LARGE,
      hostErrorText.partLeafTooLarge(unit.id, 'folder', lines, MAX_LEAF_FOLDER_LINES)
    )
  /** Parsed entry file. */
  const entry = parseSync(unit.file, readFileSync(unit.file, 'utf8'), PARSE_OPTIONS)
    .program as unknown as INode
  /** Component function. */
  const component = findComponent(entry, unit.config.component)
  /** Props naming of the component. */
  const naming = propsNaming(component)
  /** UI-only state names (none for primitives). */
  const transient = new Set(escape?.kind === 'primitive' ? [] : (escape?.transient ?? []))
  /** Facts of the part. */
  const scan = new LeafScan(naming.name, naming.locals, transient)
  if (isPassThroughPart(component, naming.name))
    report(findings, unit, HostErrorCode.PASS_THROUGH, hostErrorText.passThrough(`part:${unit.id}`))
  checkLeafSources(unit, files, scan, aliases, findings)
  reportScan(unit, scan, escape?.kind, findings)
  reportExampleCoverage(unit, findings)
}

/**
 * Walks the part's files and every `.tsx` module they render from outside the part folder, each
 * once: a component kept in another module is still part of the leaf.
 */
function checkLeafSources(
  unit: IUnit,
  files: readonly string[],
  scan: LeafScan,
  aliases: IProjectAliases | undefined,
  findings: IFinding[]
): void {
  /** Folder of the part. */
  const folder = dirname(unit.file)
  /** Files queued or walked. */
  const seen = new Set(files)
  /** Files to walk, in discovery order. */
  const queue = [...files]
  for (let index = 0; index < queue.length; index += 1) {
    for (const path of checkLeafFile(unit, queue[index] as string, scan, aliases, findings)) {
      if (seen.has(path) || !isRenderedModule(path, folder)) continue
      seen.add(path)
      queue.push(path)
    }
  }
}

/**
 * True when `path` is a `.tsx` module outside the part folder `folder` and outside every sibling
 * part folder (entering one is reported as composition instead).
 */
function isRenderedModule(path: string, folder: string): boolean {
  /** Folder holding the sibling part folders. */
  const partsRoot = dirname(folder)
  return (
    path.endsWith('.tsx') &&
    !path.startsWith(folder + sep) &&
    !(basename(partsRoot) === 'parts' && path.startsWith(partsRoot + sep)) &&
    !path.includes(`${sep}node_modules${sep}`) &&
    existsSync(path)
  )
}

/**
 * Walks one file of a part into `scan`, checks its imports and network calls, and returns its
 * relative value imports.
 */
function checkLeafFile(
  unit: IUnit,
  file: string,
  scan: LeafScan,
  aliases: IProjectAliases | undefined,
  findings: IFinding[]
): readonly string[] {
  /** File text. */
  const source = readFileSync(file, 'utf8')
  /** Parsed program. */
  const program = parseSync(file, source, PARSE_OPTIONS).program as unknown as INode
  scan.startFile(source)
  walk(program, TOP, scan)
  /** Relative value imports of the file. */
  const imports = relativeImports(program, file, aliases)
  checkImports(unit, imports, dirname(unit.file), findings)
  if (unit.origin !== 'project') checkPartFetchesAst(unit, program, findings)
  return imports
}

/** True when fragment `fragment` is one bare node: no children, slots, props, bindings or events. */
function isPassThroughFragment(fragment: IFragmentUnit): boolean {
  /** Root node of the fragment. */
  const root = fragment.definition.root as IPageNode & Record<string, unknown>
  for (const key of [
    'children',
    'slots',
    'slot',
    'props',
    'bind',
    'on',
    'when',
    'template',
    'states'
  ])
    if (root[key] !== undefined) return false
  return true
}

/**
 * Runs the escape-leaf checks over every part with a hand-written component (project, library and
 * plugin parts) and over every fragment. Strict only.
 */
export function checkEscapeLeaves(project: IProject, findings: IFinding[]): void {
  for (const unit of project.units.values()) {
    if (unit.kind !== 'part' || unit.config.kind !== 'part') continue
    if (!/\.tsx?$/.test(unit.file) || !existsSync(unit.file)) continue
    checkEscapeLeaf(unit, project.aliases, findings)
  }
  for (const fragment of project.fragments.values()) {
    if (!isPassThroughFragment(fragment)) continue
    findings.push({
      level: 'error',
      path: fragment.path,
      code: HostErrorCode.PASS_THROUGH,
      address: `fragment:${fragment.id}`,
      message: `[${HostErrorCode.PASS_THROUGH}] ${hostErrorText.passThrough(`fragment:${fragment.id}`)}`
    })
  }
}

/** Reads the ledger at the project root, or `undefined` when there is none. */
function readLedger(root: string): ILedger | undefined {
  /** Ledger path. */
  const path = join(root, EXEMPTION_LEDGER_FILE)
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as ILedger) : undefined
}

/** True when `testRef` (`<file>#<title>`) names an `it.fails` test under `root`. */
function isRedGapTest(root: string, testRef: string): boolean {
  /** Separator between file and title. */
  const hash = testRef.indexOf('#')
  if (hash <= 0) return false
  /** Test file path. */
  const file = join(root, testRef.slice(0, hash))
  if (!existsSync(file)) return false
  /** Test title. */
  const title = testRef.slice(hash + 1)
  /** Test file text. */
  const text = readFileSync(file, 'utf8')
  return ["'", '"', '`'].some((quote) => text.includes(`it.fails(${quote}${title}${quote}`))
}

/** Pushes a ledger finding. */
function reportLedger(findings: IFinding[], code: string, message: string): void {
  findings.push({
    level: 'error',
    path: EXEMPTION_LEDGER_FILE,
    code,
    address: `file:${EXEMPTION_LEDGER_FILE}`,
    message: `[${code}] ${message}`
  })
}

/**
 * Applies `part.exemptions.json`: removes the findings its valid entries name, and reports stale
 * entries and entries over the budget. Rewrites `findings` in place in O(findings + entries).
 */
export function applyExemptions(project: IProject, findings: IFinding[]): void {
  /** Parsed ledger. */
  const ledger = readLedger(project.root)
  if (ledger === undefined) return
  /** Ledger entries. */
  const entries = Array.isArray(ledger.entries) ? (ledger.entries as ILedgerEntry[]) : []
  /** Valid entries keyed by `<address> <code>`, with their gap ids. */
  const valid = new Map<string, string>()
  /** Keys that silenced at least one finding. */
  const used = new Set<string>()
  /** New ledger findings. */
  const ledgerFindings: IFinding[] = []
  for (const entry of entries) {
    /** Gap id for messages. */
    const gap = typeof entry.gap === 'string' ? entry.gap : '?'
    if (
      typeof entry.part !== 'string' ||
      typeof entry.code !== 'string' ||
      typeof entry.test !== 'string'
    )
      reportLedger(
        ledgerFindings,
        HostErrorCode.EXEMPTION_STALE,
        hostErrorText.exemptionStale(gap, 'the entry lacks part, code or test')
      )
    else if (!isRedGapTest(project.root, entry.test))
      reportLedger(
        ledgerFindings,
        HostErrorCode.EXEMPTION_STALE,
        hostErrorText.exemptionStale(gap, `${entry.test} is not an it.fails test`)
      )
    else valid.set(`part:${entry.part} ${entry.code}`, gap)
  }
  /** Findings that stay. */
  const kept = findings.filter((finding) => {
    /** Ledger key of the finding. */
    const key = `${finding.address ?? ''} ${finding.code ?? ''}`
    if (!valid.has(key)) return true
    used.add(key)
    return false
  })
  for (const [key, gap] of valid)
    if (!used.has(key))
      reportLedger(
        ledgerFindings,
        HostErrorCode.EXEMPTION_STALE,
        hostErrorText.exemptionStale(gap, 'it exempts no current finding')
      )
  /** Declared budget. */
  const budget = typeof ledger.budget === 'number' ? ledger.budget : 0
  if (entries.length > budget)
    reportLedger(
      ledgerFindings,
      HostErrorCode.EXEMPTION_OVER_BUDGET,
      hostErrorText.exemptionOverBudget(entries.length, budget)
    )
  findings.splice(0, findings.length, ...kept, ...ledgerFindings)
}
