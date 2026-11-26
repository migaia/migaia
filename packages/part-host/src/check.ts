/**
 * Project contract checker (`@migaia/part-host` equivalent in the POC): Orchestrates unit checks
 * (`check-units.ts`), page/node checks (part resolution, cells, templates, `$item` placement), and
 * exports source-structure checks (`check-structure.ts`).
 */
import type { IColumnTemplateNode } from './define.ts'
import { checkPageAriaIdRefs } from './check-aria.ts'
import { buildErrorCodeIndex, checkPageChainErrors } from './check-errors.ts'
import {
  checkFragmentRecursion,
  checkPageFormsAndSlots,
  checkPluginConflicts
} from './check-fragments.ts'
import { checkPageRouterExtras, checkPageTransactionStores, checkUnit } from './check-units.ts'
import { HostErrorCode } from './error-code.ts'
import {
  columnsOf,
  isItemRef,
  resolveHookUnit,
  resolvePartId,
  type IPage,
  type IPageNode,
  type IProject
} from './scan.ts'
import { hostErrorText } from './text.ts'

export {
  checkSourceStructure,
  classifyCodeLines,
  countCodeLines,
  MAX_FILE_CODE_LINES,
  MAX_FUNCTION_CODE_LINES,
  measureFileStructure,
  type IFileStructureMetrics
} from './check-structure.ts'

/** One diagnostic finding reported by `checkProject` or `checkSourceStructure`. */
export type IFinding = {
  readonly level: 'error' | 'warning'
  readonly path: string
  readonly message: string
}

/** True when a value (or nested plain object/array) contains a `{ "$item": ... }` reference. */
function hasItemRef(value: unknown): boolean {
  if (isItemRef(value)) return true
  if (Array.isArray(value)) return value.some(hasItemRef)
  if (value !== null && typeof value === 'object') return Object.values(value).some(hasItemRef)
  return false
}

/**
 * Checks a column template subtree: every part must resolve unambiguously and containers must
 * accept children.
 */
function checkTemplateNode(
  project: IProject,
  pagePath: string,
  where: string,
  tpl: IColumnTemplateNode,
  findings: IFinding[]
): void {
  /** Resolved part reference for `tpl.part`. */
  const resolved = resolvePartId(project, tpl.part)
  if (resolved.status === 'ambiguous') {
    findings.push({
      level: 'error',
      path: pagePath,
      message: `${where} › template "${tpl.id}": ${hostErrorText.ambiguousUnitId('part', tpl.part, resolved.candidates)}`
    })
  } else if (resolved.status === 'missing') {
    findings.push({
      level: 'error',
      path: pagePath,
      message: `${where} › template "${tpl.id}": ${hostErrorText.unitNotFound('part', tpl.part)}`
    })
  } else if (
    (tpl.children?.length ?? 0) > 0 &&
    resolved.unit.config.kind === 'part' &&
    resolved.unit.config.container !== true
  ) {
    findings.push({
      level: 'error',
      path: pagePath,
      message: `${where} › template "${tpl.id}": part "${tpl.part}" does not accept children`
    })
  }
  for (const child of tpl.children ?? [])
    checkTemplateNode(project, pagePath, where, child, findings)
}

/**
 * Checks one page node for part resolution, column cell contracts, hooks, template parts, and
 * `$item` placement.
 */
function checkPageNode(
  project: IProject,
  page: IPage,
  node: IPageNode,
  inTemplate: boolean,
  findings: IFinding[]
): void {
  /** Node diagnostic prefix. */
  const where = `node "${node.id}"`
  if (node.fragment === undefined || (typeof node.part === 'string' && node.part.length > 0)) {
    /** Part resolution outcome for `node.part`. */
    const partRes = resolvePartId(project, node.part)
    if (partRes.status === 'ambiguous') {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: ${hostErrorText.ambiguousUnitId('part', node.part, partRes.candidates)}`
      })
    } else if (partRes.status === 'missing') {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: ${hostErrorText.unitNotFound('part', node.part)}`
      })
    }
  }

  for (const h of node.hooks ?? []) {
    if (resolveHookUnit(project.units, h.use) === undefined) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: ${hostErrorText.unitNotFound('hook', h.use)}`
      })
    }
  }

  if (!inTemplate) {
    for (const [prop, value] of Object.entries(node.props ?? {})) {
      if (prop !== 'columns' && hasItemRef(value)) {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: prop "${prop}" uses $item outside a template`
        })
      }
    }
    for (const [prop, value] of Object.entries(node.bind ?? {})) {
      if (hasItemRef(value)) {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: bind "${prop}" uses $item outside a template`
        })
      }
    }
    for (const [name, value] of Object.entries(node.aria ?? {})) {
      if (hasItemRef(value)) {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: aria "${name}" uses $item outside a template`
        })
      }
    }
    for (const entry of node.boundary?.resetOn ?? []) {
      if (hasItemRef(entry)) {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: boundary.resetOn uses $item outside a template`
        })
      }
    }
  }

  /** Table column definitions on this node. */
  const cols = columnsOf(node)
  for (let i = 0; i < cols.length; i += 1) {
    const col = cols[i]
    /** Column diagnostic label. */
    const colLabel = col.field || col.header || String(i)
    if (col.format === 'custom' && !col.cell) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where} › column "${colLabel}": format "custom" requires a cell part id`
      })
    }
    if (col.cell !== undefined) {
      /** Resolved custom cell part reference. */
      const cellRes = resolvePartId(project, col.cell)
      if (cellRes.status === 'ambiguous') {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where} › column "${colLabel}": ${hostErrorText.ambiguousUnitId('part', col.cell, cellRes.candidates)}`
        })
      } else if (cellRes.status === 'missing') {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where} › column "${colLabel}": ${hostErrorText.unitNotFound('cell part', col.cell)}`
        })
      } else if (cellRes.unit.config.kind === 'part' && cellRes.unit.config.role !== 'cell') {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where} › column "${colLabel}": part "${col.cell}" cannot be used as a cell (missing role: 'cell')`
        })
      }
    }
    if (col.cellProps !== undefined && hasItemRef(col.cellProps)) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where} › column "${colLabel}": cellProps cannot use $item (use a template column instead)`
      })
    }
    if (col.template !== undefined) {
      checkTemplateNode(
        project,
        page.path,
        `${where} › column "${colLabel}"`,
        col.template,
        findings
      )
    }
  }

  /** Whether child nodes execute inside a list template scope. */
  const childInTemplate = inTemplate || node.template !== undefined
  for (const child of node.children ?? [])
    checkPageNode(project, page, child, childInTemplate, findings)
}

/** Checks every unit, project plugin config (`http`/`router`), and page of the project. */
export function checkProject(project: IProject): IFinding[] {
  /** Collected error and warning findings. */
  const findings: IFinding[] = []
  if (
    project.config.http !== undefined &&
    !project.pluginRegistry.httpFeatures.has(project.config.http)
  ) {
    findings.push({
      level: 'error',
      path: 'part.config.ts',
      message: `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] ${hostErrorText.unknownPluginExtension('http feature', project.config.http, [...project.pluginRegistry.httpFeatures.keys()])}`
    })
  }
  if (
    project.config.router !== undefined &&
    !project.pluginRegistry.routerEmitters.has(project.config.router)
  ) {
    findings.push({
      level: 'error',
      path: 'part.config.ts',
      message: `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] ${hostErrorText.unknownPluginExtension('router engine', project.config.router, [...project.pluginRegistry.routerEmitters.keys()])}`
    })
  }
  checkPluginConflicts(project, findings)
  checkFragmentRecursion(project, findings)
  /** Indexed application error codes across `errors/*.ts` units (checks duplicates). */
  const errorIndex = buildErrorCodeIndex(project, findings)
  for (const unit of project.units.values()) checkUnit(project, unit, findings, errorIndex)
  for (const page of project.pages) {
    checkPageRouterExtras(project, page, findings)
    checkPageNode(project, page, page.root, false, findings)
    checkPageChainErrors(page, page.root, errorIndex, findings)
    checkPageTransactionStores(project, page, page.root, findings)
    checkPageFormsAndSlots(project, page, page.root, findings)
    checkPageAriaIdRefs(page, findings)
  }
  return findings
}
