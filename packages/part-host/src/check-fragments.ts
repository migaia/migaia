/**
 * Plugin conflict, model Standard Schema, form engine, and fragment slot contract checker
 * (`framework/check-fragments.ts`, D21/D22 & Wave 5 Core R10/R11/R15/Parts R9).
 */
import type { IFinding } from './check.ts'
import { HostErrorCode } from './error-code.ts'
import { resolveFragmentUnit } from './fragments.ts'
import {
  resolvePartId,
  unitKey,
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
 * Validates `defineModel({ schema?, standardSchema?, adapter? })` (D21 / State R18):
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

  for (const child of node.children ?? []) {
    checkPageFormsAndSlots(project, page, child, findings)
  }
}
