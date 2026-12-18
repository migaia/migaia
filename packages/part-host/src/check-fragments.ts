/**
 * Plugin conflict, model Standard Schema, form engine, and fragment slot contract checker
 * (`framework/check-fragments.ts`).
 */
import { ModelFieldType } from '@migaia/part-runtime'
import { childNodesOf, isSlotNode, collectPlaceholderSlots } from './page-tree.ts'
import type { IFinding } from './check.ts'
import { HostErrorCode } from './error-code.ts'
import { isFragmentPropRef, resolveFragmentUnit } from './fragments.ts'
import {
  resolvePartId,
  unitKey,
  type IFragmentUnit,
  type IPage,
  type IPageNode,
  type IProject,
  type IUnit
} from './scan.ts'
import { hostErrorText } from './text.ts'

/**
 * Reports `[PLUGIN_CONFLICT]` for every duplicate emitter or qualified part id detected during
 * scan.
 */
export function checkPluginConflicts(project: IProject, findings: IFinding[]): void {
  for (const conflict of project.pluginRegistry.conflicts) {
    findings.push({
      level: 'error',
      path: 'part.config.ts',
      message: `[${HostErrorCode.PLUGIN_CONFLICT}] ${hostErrorText.pluginConflict(conflict.kind, conflict.id, conflict.existingPlugin, conflict.conflictingPlugin)}`
    })
  }
}

/** Unwraps TS assertions and parentheses around an AST expression. */
function unwrapAst(node: any): any {
  let cur = node
  while (
    cur?.type === 'TSAsExpression' ||
    cur?.type === 'TSSatisfiesExpression' ||
    cur?.type === 'TSNonNullExpression' ||
    cur?.type === 'ParenthesizedExpression'
  ) {
    cur = cur.expression
  }
  return cur
}

/** Checks whether an object literal AST node declares the Standard Schema `'~standard'` property. */
function objectHasStandardKey(node: any): boolean {
  if (node?.type !== 'ObjectExpression') return false
  for (const prop of node.properties ?? []) {
    if (prop.type === 'SpreadElement') return true
    if (prop.type === 'Property') {
      const name = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value
      if (name === '~standard') return true
    }
  }
  return false
}

/** Finds the initializer AST node of an exported variable named `exportName`. */
function findExportedInitializer(
  program: any,
  exportName: string
): { readonly found: boolean; readonly init?: any } {
  for (const stmt of program.body ?? []) {
    if (stmt.type !== 'ExportNamedDeclaration') continue
    const decl = stmt.declaration
    if (decl?.type === 'VariableDeclaration') {
      for (const v of decl.declarations ?? []) {
        if (v.id?.type === 'Identifier' && v.id.name === exportName) {
          return { found: true, init: unwrapAst(v.init) }
        }
      }
    }
  }
  return { found: false }
}

/**
 * Validates `defineModel({ schema?, standardSchema?, adapter? })`:
 *
 * - Unknown `adapter` fails with `UNKNOWN_PLUGIN_EXTENSION`;
 * - Missing `schema` export or plain literal schema lacking `'~standard'` without an adapter fails
 *   with `INVALID_MODEL_SCHEMA`.
 */
export function checkModelSchemaContract(
  project: IProject,
  unit: IUnit,
  program: any,
  findings: IFinding[]
): void {
  if (unit.config.kind !== 'model') return
  const cfg = unit.config
  checkModelFieldTypes(unit, findings)
  if (cfg.adapter !== undefined && !project.pluginRegistry.schemaAdapters.has(cfg.adapter)) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] ${hostErrorText.unknownPluginExtension('schema adapter', cfg.adapter, [...project.pluginRegistry.schemaAdapters.keys()])}`
    })
  }
  if (cfg.schema === undefined) return
  if (!unit.exports.has(cfg.schema)) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: `[${HostErrorCode.INVALID_MODEL_SCHEMA}] ${hostErrorText.invalidModelSchema(cfg.schema, 'named export not found')}`
    })
    return
  }
  if (cfg.adapter !== undefined || cfg.standardSchema === true) return
  /** AST initializer of the exported `schema` symbol. */
  const { found, init } = findExportedInitializer(program, cfg.schema)
  if (!found || init === undefined) return
  if (
    init.type === 'Literal' ||
    init.type === 'ArrayExpression' ||
    init.type === 'TemplateLiteral'
  ) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: `[${HostErrorCode.INVALID_MODEL_SCHEMA}] ${hostErrorText.invalidModelSchema(cfg.schema, 'must implement Standard Schema (~standard) or declare an adapter')}`
    })
  } else if (init.type === 'ObjectExpression' && !objectHasStandardKey(init)) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: `[${HostErrorCode.INVALID_MODEL_SCHEMA}] ${hostErrorText.invalidModelSchema(cfg.schema, 'object literal is missing "~standard" and no adapter is declared')}`
    })
  }
}

/**
 * Reports each model field whose `type` is not one of `ModelFieldType`, and each `enum` field that
 * lists no options.
 */
function checkModelFieldTypes(unit: IUnit, findings: IFinding[]): void {
  /** Declared fields of the model. */
  const fields = (
    unit.config as {
      readonly fields?: Readonly<Record<string, { type?: unknown; options?: unknown }>>
    }
  ).fields
  for (const [field, spec] of Object.entries(fields ?? {})) {
    /** Declared type of the field. */
    const type = String(spec?.type)
    if (type === ModelFieldType.enum && !(Array.isArray(spec?.options) && spec.options.length > 0))
      findings.push({
        level: 'error',
        path: unit.path,
        message: `[${HostErrorCode.MODEL_ENUM_OPTIONS_MISSING}] ${hostErrorText.modelEnumOptionsMissing(field)}`
      })
    if (Object.hasOwn(ModelFieldType, type)) continue
    findings.push({
      level: 'error',
      path: unit.path,
      message: `[${HostErrorCode.MODEL_FIELD_TYPE_UNKNOWN}] ${hostErrorText.modelFieldTypeUnknown(field, type, Object.keys(ModelFieldType))}`
    })
  }
}

/** Recursively checks `node.form` (`model`, `engine`) and `node.fragment` / `node.slots` contracts. */
export function checkPageFormsAndSlots(
  project: IProject,
  page: IPage,
  node: IPageNode,
  findings: IFinding[]
): void {
  /** Diagnostic node prefix. */
  const where = `node "${node.id}"`
  if (node.form !== undefined) {
    if (!project.units.has(unitKey('model', node.form.model))) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `[${HostErrorCode.UNIT_NOT_FOUND}] ${where}: ${hostErrorText.unitNotFound('model', node.form.model)}`
      })
    }
    if (
      node.form.engine !== undefined &&
      !project.pluginRegistry.formEmitters.has(node.form.engine)
    ) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] ${where}: ${hostErrorText.unknownPluginExtension('form engine', node.form.engine, [...project.pluginRegistry.formEmitters.keys()])}`
      })
    }
  }

  if (node.fragment !== undefined) {
    /** Resolved fragment definition for `node.fragment`. */
    const frag = resolveFragmentUnit(project, node.fragment)
    if (frag === undefined) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `[${HostErrorCode.UNIT_NOT_FOUND}] ${where}: ${hostErrorText.unitNotFound('fragment', node.fragment)}`
      })
    } else {
      const declaredSlots = frag.definition.slots ?? {}
      const providedSlots = node.slots ?? {}
      for (const slotName of Object.keys(providedSlots)) {
        if (!(slotName in declaredSlots)) {
          findings.push({
            level: 'error',
            path: page.path,
            message: `[${HostErrorCode.UNKNOWN_SLOT}] ${where}: ${hostErrorText.unknownSlot(frag.id, slotName)}`
          })
        }
        const override = providedSlots[slotName]
        if (override !== undefined && override.part !== undefined) {
          const res = resolvePartId(project, override.part)
          if (res.status === 'missing') {
            findings.push({
              level: 'error',
              path: page.path,
              message: `${where} › slot "${slotName}": ${hostErrorText.unitNotFound('part', override.part)}`
            })
          } else if (res.status === 'ambiguous') {
            findings.push({
              level: 'error',
              path: page.path,
              message: `${where} › slot "${slotName}": ${hostErrorText.ambiguousUnitId('part', override.part, res.candidates)}`
            })
          }
        }
      }
      for (const [slotName, spec] of Object.entries(declaredSlots)) {
        if (spec.required === true && !(slotName in providedSlots)) {
          findings.push({
            level: 'error',
            path: page.path,
            message: `[${HostErrorCode.MISSING_REQUIRED_SLOT}] ${where}: ${hostErrorText.missingRequiredSlot(frag.id, slotName)}`
          })
        }
      }
    }
  }

  for (const child of childNodesOf(node)) {
    checkPageFormsAndSlots(project, page, child, findings)
  }
}

/**
 * Walks one fragment subtree along unguarded paths (no `template` and no `when`) using O(V+E)
 * 3-color DFS (`visiting` active recursion set, `visited` completed-safe set, mutable `path` stack)
 * to detect static self-recursion or mutual fragment cycles without revisiting nodes.
 */
function walkUnguardedFragmentRefs(
  project: IProject,
  node: IPageNode,
  visiting: Set<string>,
  visited: Set<string>,
  path: string[],
  out: string[][]
): void {
  if (node.template !== undefined || node.when !== undefined) return
  if (node.fragment !== undefined) {
    /** Resolved referenced fragment definition. */
    const target = resolveFragmentUnit(project, node.fragment)
    if (target !== undefined) {
      if (visiting.has(target.id)) {
        /** Start index of the cycle within `path`. */
        const cycleStart = path.indexOf(target.id)
        out.push(cycleStart >= 0 ? [...path.slice(cycleStart), target.id] : [target.id, target.id])
        return
      }
      if (!visited.has(target.id)) {
        visiting.add(target.id)
        path.push(target.id)
        walkUnguardedFragmentRefs(project, target.definition.root, visiting, visited, path, out)
        path.pop()
        visiting.delete(target.id)
        visited.add(target.id)
      }
    }
  }
  for (const child of childNodesOf(node)) {
    walkUnguardedFragmentRefs(project, child, visiting, visited, path, out)
  }
}

/** Reports `{ $prop }` references under `node` that name a prop `declared` lacks. */
function reportUnknownPropRefs(
  frag: IFragmentUnit,
  node: IPageNode,
  declared: Readonly<Record<string, unknown>>,
  findings: IFinding[]
): void {
  for (const value of Object.values(node.props ?? {})) {
    if (!isFragmentPropRef(value) || value.$prop in declared) continue
    findings.push({
      level: 'error',
      path: frag.path,
      code: HostErrorCode.FRAGMENT_PROP_UNKNOWN,
      address: `fragment:${frag.id}`,
      message: `[${HostErrorCode.FRAGMENT_PROP_UNKNOWN}] ${hostErrorText.fragmentPropUnknown(frag.id, node.id, value.$prop)}`
    })
  }
  for (const child of node.children ?? []) reportUnknownPropRefs(frag, child, declared, findings)
  for (const slot of Object.values(node.slots ?? {}))
    if (isSlotNode(slot)) reportUnknownPropRefs(frag, slot, declared, findings)
}

/** Checks that every `{ $prop }` reference in a fragment names a prop the fragment declares. */
export function checkFragmentPropRefs(project: IProject, findings: IFinding[]): void {
  for (const frag of project.fragments.values())
    reportUnknownPropRefs(frag, frag.definition.root, frag.definition.props ?? {}, findings)
}

/**
 * Checks that every `{ slot }` placeholder in a fragment names a slot the fragment declares; any
 * other placeholder would render nothing.
 */
export function checkFragmentPlaceholders(project: IProject, findings: IFinding[]): void {
  for (const frag of project.fragments.values()) {
    if (frag.definition.root === undefined) continue
    /** Slots the placeholders stand for. */
    const used = new Set<string>()
    collectPlaceholderSlots(frag.definition.root, used)
    for (const slot of used) {
      if (slot in (frag.definition.slots ?? {})) continue
      findings.push({
        level: 'error',
        path: frag.path,
        code: HostErrorCode.UNKNOWN_SLOT,
        address: `fragment:${frag.id}`,
        message: `[${HostErrorCode.UNKNOWN_SLOT}] ${hostErrorText.unknownSlot(frag.id, slot)}`
      })
    }
  }
}

/** Props every node accepts whatever its part declares; the generator applies them to the part root. */
const UNIVERSAL_NODE_PROPS = new Set(['className', 'style'])

/**
 * Reports each prop or bind key of `node` that its resolved part does not declare
 * (`NODE_PROP_UNKNOWN`) at `address`. A node that uses a fragment may also set the props that
 * fragment declares, since those reach the fragment's `{ $prop }` reads. Nodes whose part does not
 * resolve are reported elsewhere.
 */
export function reportUnknownNodeProps(
  project: IProject,
  path: string,
  address: string,
  node: IPageNode,
  findings: IFinding[]
): void {
  if (typeof node.part !== 'string' || node.part.length === 0) return
  /** Resolved part of the node. */
  const res = resolvePartId(project, node.part)
  if (res.status !== 'found' || res.unit.config.kind !== 'part') return
  /** Props the part declares. */
  const declared = res.unit.config.props ?? {}
  /** Props the used fragment declares; empty when the node uses none or it does not resolve. */
  const fragmentProps =
    typeof node.fragment === 'string'
      ? (resolveFragmentUnit(project, node.fragment)?.definition.props ?? {})
      : {}
  for (const key of [...Object.keys(node.props ?? {}), ...Object.keys(node.bind ?? {})]) {
    if (key in declared || key in fragmentProps || UNIVERSAL_NODE_PROPS.has(key)) continue
    findings.push({
      level: 'error',
      path,
      code: HostErrorCode.NODE_PROP_UNKNOWN,
      address,
      message: `[${HostErrorCode.NODE_PROP_UNKNOWN}] ${hostErrorText.nodePropUnknown(node.id, res.unit.id, key)}`
    })
  }
}

/** Walks a fragment subtree and reports undeclared node props at the fragment address. */
function reportFragmentNodeProps(
  project: IProject,
  frag: IFragmentUnit,
  node: IPageNode,
  findings: IFinding[]
): void {
  reportUnknownNodeProps(project, frag.path, `fragment:${frag.id}`, node, findings)
  for (const child of childNodesOf(node)) reportFragmentNodeProps(project, frag, child, findings)
}

/** Checks every fragment node for props its part does not declare (`NODE_PROP_UNKNOWN`). */
export function checkFragmentNodeProps(project: IProject, findings: IFinding[]): void {
  for (const frag of project.fragments.values())
    reportFragmentNodeProps(project, frag, frag.definition.root, findings)
}

/**
 * Reports each `editor.preview.parents` ancestor that resolves to no part
 * (`PREVIEW_PARENT_UNKNOWN`). An ancestor that resolves to several parts is reported as ambiguous,
 * with the candidates.
 */
export function checkPreviewParents(project: IProject, findings: IFinding[]): void {
  for (const unit of project.units.values()) {
    if (unit.kind !== 'part' || unit.config.kind !== 'part') continue
    for (const parent of unit.config.editor?.preview?.parents ?? []) {
      /** Resolution of the named ancestor. */
      const res = resolvePartId(project, parent.part)
      if (res.status === 'found') continue
      /** Code for an ancestor that names no part or several. */
      const code =
        res.status === 'ambiguous'
          ? HostErrorCode.AMBIGUOUS_UNIT_ID
          : HostErrorCode.PREVIEW_PARENT_UNKNOWN
      /** Finding text naming the candidates when the ancestor is ambiguous. */
      const text =
        res.status === 'ambiguous'
          ? hostErrorText.ambiguousUnitId('part', parent.part, res.candidates)
          : hostErrorText.previewParentUnknown(unit.id, parent.part)
      findings.push({
        level: 'error',
        path: unit.path,
        code,
        address: `part:${unit.id}`,
        message: `[${code}] ${text}`
      })
    }
  }
}

/**
 * Reports each recursive fragment that declares props (`RECURSIVE_FRAGMENT_PROPS`): its shared
 * wrapper passes no host props, so the props could never arrive.
 */
export function checkRecursiveFragmentProps(project: IProject, findings: IFinding[]): void {
  for (const frag of project.fragments.values()) {
    if (frag.definition.recursive !== true) continue
    if (Object.keys(frag.definition.props ?? {}).length === 0) continue
    findings.push({
      level: 'error',
      path: frag.path,
      code: HostErrorCode.RECURSIVE_FRAGMENT_PROPS,
      address: `fragment:${frag.id}`,
      message: `[${HostErrorCode.RECURSIVE_FRAGMENT_PROPS}] ${hostErrorText.recursiveFragmentProps(frag.id)}`
    })
  }
}

/**
 * Checks all scanned fragments for unconditional self-recursion (without a `template` or `when`
 * data guard) in O(V+E) time using 3-color DFS.
 */
export function checkFragmentRecursion(project: IProject, findings: IFinding[]): void {
  /** Fragments already explored and confirmed cycle-free across the project. */
  const visited = new Set<string>()
  for (const frag of project.fragments.values()) {
    if (visited.has(frag.id)) continue
    /** Active DFS recursion stack membership for O(1) cycle detection. */
    const visiting = new Set<string>([frag.id])
    /** Ordered active DFS path used only to format cycle diagnostics. */
    const path = [frag.id]
    /** Detected unguarded recursion cycles reachable from `frag.id`. */
    const cycles: string[][] = []
    walkUnguardedFragmentRefs(project, frag.definition.root, visiting, visited, path, cycles)
    visiting.delete(frag.id)
    visited.add(frag.id)
    if (cycles.length > 0) {
      findings.push({
        level: 'error',
        path: frag.path,
        message: `[${HostErrorCode.INFINITE_FRAGMENT_RECURSION}] ${hostErrorText.infiniteFragmentRecursion(frag.id, cycles[0])}`
      })
    }
  }
}
