/**
 * Project contract checker (`@migaia/part-host` equivalent in the POC): Orchestrates unit checks
 * (`check-units.ts`), page/node checks (part resolution, cells, templates, `$item` placement), and
 * exports source-structure checks (`check-structure.ts`).
 */
import { checkRules } from './rules-units.ts'
import { slotNodesOf } from './page-tree.ts'
import type { IColumnTemplateNode } from './define.ts'
import { checkPageAriaIdRefs } from './check-aria.ts'
import { checkPageAgents } from './page-agent.ts'
import { checkPageMajors, checkPartMigrations, checkTreeMajors } from './part-migrate.ts'
import { checkFeatureProviders, checkFlows } from './part-flow.ts'
import { checkGridCells, checkLayoutSlots, checkNodeLayoutLayer } from './check-layout.ts'
import { buildErrorCodeIndex, checkPageChainErrors } from './check-errors.ts'
import {
  checkFragmentPlaceholders,
  checkFragmentPropRefs,
  checkRecursiveFragmentProps,
  checkFragmentNodeProps,
  checkFragmentRecursion,
  checkPreviewParents,
  checkPageFormsAndSlots,
  checkPluginConflicts,
  reportUnknownNodeProps
} from './check-fragments.ts'
import { applyExemptions, checkEscapeLeaves } from './check-escape.ts'
import { checkMetadataDiscipline } from './check-metadata-discipline.ts'
import { checkPageRouterExtras, checkPageTransactionStores, checkUnit } from './check-units.ts'
import { HostErrorCode } from './error-code.ts'
import type { ILocation } from './loc.ts'
import { layoutTreePage } from './node-layout.ts'
import { validateNodeResponsiveAndStates } from './node-styles.ts'
import {
  columnsOf,
  isItemRef,
  resolveHookUnit,
  resolvePartId,
  unitKey,
  type IPage,
  type IPageNode,
  type IProject,
  type IUnit
} from './scan.ts'
import { hostErrorText } from './text.ts'

export {
  applyExemptions,
  checkEscapeLeaves,
  EXEMPTION_LEDGER_FILE,
  MAX_LEAF_FOLDER_LINES,
  MAX_LEAF_FUNCTION_LINES,
  MetadataForm
} from './check-escape.ts'
export {
  checkMetadataDiscipline,
  MAX_PART_CODE_LINES,
  MAX_UNIT_CODE_LINES,
  type IMetadataDisciplineOptions
} from './check-metadata-discipline.ts'
export {
  checkSourceStructure,
  classifyCodeLines,
  countCodeLines,
  MAX_FILE_CODE_LINES,
  MAX_FUNCTION_CODE_LINES,
  measureFileStructure,
  type IFileStructureMetrics
} from './check-structure.ts'

/** Mechanical edit command attached to a finding when the fix is deterministic. */
export type IFindingFix = {
  readonly command: string
  readonly payload: Readonly<Record<string, unknown>>
}

/** One machine-actionable diagnostic finding reported by `checkProject` or `checkSourceStructure`. */
export type IFinding = {
  readonly level: 'error' | 'warning'
  readonly path: string
  readonly message: string
  readonly code?: string
  readonly address?: string
  readonly loc?: ILocation
  readonly related?: readonly string[]
  readonly fix?: IFindingFix
}

/** Optional scoping parameters for `checkProject`. */
export type ICheckProjectOptions = {
  /** Optional canonical address prefix/exact scope (e.g. `effect:order-actions` or `page:orders`). */
  readonly scope?: string
  /** When true, enforces all metadata-first granularity, i18n, and app-UI checks as errors. */
  readonly strict?: boolean
  /** Optional app root directory containing `src/` for `APP_HANDWRITTEN_UI` checks. */
  readonly appRoot?: string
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
  // A slot placeholder inside a layout or fragment tree is not a part instance.
  if (node.slot !== undefined) return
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
  reportUnknownNodeProps(project, page.path, `node:${page.id}/${node.id}`, node, findings)

  validateNodeResponsiveAndStates(page, node, findings)
  checkNodeLayoutLayer(page, node, findings)
  checkGridCells(page, node, findings)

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
  // A slotted node renders once with its part, not once per template row.
  for (const slotted of slotNodesOf(node))
    checkPageNode(project, page, slotted, inTemplate, findings)
}

/**
 * Checks `page.layout` reference, dual-mode layout config (`component` or `root`), and
 * `layoutSlots`.
 */
function checkPageLayout(project: IProject, page: IPage, findings: IFinding[]): void {
  if (page.layout === undefined) return
  /** Resolved layout unit declared by `page.layout`. */
  const layoutUnit = project.units.get(unitKey('layout', page.layout))
  if (layoutUnit === undefined || layoutUnit.config.kind !== 'layout') {
    findings.push({
      level: 'error',
      path: page.path,
      code: HostErrorCode.UNIT_NOT_FOUND,
      message: `[${HostErrorCode.UNIT_NOT_FOUND}] page "${page.id}": ${hostErrorText.unitNotFound('layout', page.layout)}`
    })
    return
  }
  const cfg = layoutUnit.config
  if (cfg.component === undefined && cfg.root === undefined) {
    findings.push({
      level: 'error',
      path: layoutUnit.path,
      message: `layout "${layoutUnit.id}" must declare either "component" or metadata "root"`
    })
  }
  if (cfg.component !== undefined && !layoutUnit.exports.has(cfg.component)) {
    findings.push({
      level: 'error',
      path: layoutUnit.path,
      message: `layout "${layoutUnit.id}" references missing export "${cfg.component}"`
    })
  }
  if (page.layoutSlots !== undefined) {
    /** Declared slot name set when the layout restricts slot names. */
    const declaredSlots = Array.isArray(cfg.slots)
      ? new Set(cfg.slots)
      : cfg.slots !== undefined
        ? new Set(Object.keys(cfg.slots))
        : undefined
    for (const [slotName, override] of Object.entries(page.layoutSlots)) {
      if (declaredSlots !== undefined && !declaredSlots.has(slotName)) {
        findings.push({
          level: 'error',
          path: page.path,
          code: HostErrorCode.UNKNOWN_SLOT,
          message: `[${HostErrorCode.UNKNOWN_SLOT}] page "${page.id}": ${hostErrorText.unknownSlot(layoutUnit.id, slotName)}`
        })
      }
      if ('id' in override && typeof override.id === 'string' && override.id.length > 0) {
        checkPageNode(project, page, override, false, findings)
      }
    }
  }
}

/**
 * Checks the metadata tree of a `defineLayout({ root })` unit like a page tree, addressed as
 * `layout:<id>`, and requires each slot to be placed once.
 */
function checkLayoutTree(project: IProject, unit: IUnit, findings: IFinding[]): void {
  /** The layout tree as a page addressed `layout:<id>`. */
  const page = layoutTreePage(unit)
  if (page === undefined) return
  checkPageNode(project, page, page.root, false, findings)
  checkLayoutSlots(page, page.root, new Map(), findings)
}

/** Checks every unit, project plugin config (`http`/`router`), and page of the project. */
export function checkProject(project: IProject, options?: ICheckProjectOptions): IFinding[] {
  /** Collected error and warning findings. */
  const findings: IFinding[] = []
  if (
    project.config.http !== undefined &&
    !project.pluginRegistry.httpFeatures.has(project.config.http)
  ) {
    findings.push({
      level: 'error',
      path: 'part.config.ts',
      code: HostErrorCode.UNKNOWN_PLUGIN_EXTENSION,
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
      code: HostErrorCode.UNKNOWN_PLUGIN_EXTENSION,
      message: `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] ${hostErrorText.unknownPluginExtension('router engine', project.config.router, [...project.pluginRegistry.routerEmitters.keys()])}`
    })
  }
  checkPluginConflicts(project, findings)
  checkFragmentRecursion(project, findings)
  checkRecursiveFragmentProps(project, findings)
  checkFragmentPropRefs(project, findings)
  // A placeholder of an undeclared slot renders nothing.
  checkFragmentPlaceholders(project, findings)
  checkPreviewParents(project, findings)
  checkFragmentNodeProps(project, findings)
  /** Indexed application error codes across `errors/*.ts` units (checks duplicates). */
  const errorIndex = buildErrorCodeIndex(project, findings)
  checkPartMigrations(project, findings)
  checkTreeMajors(project, findings)
  checkFlows(project, findings)
  checkRules(project, findings)
  checkFeatureProviders(project, findings)
  for (const unit of project.units.values()) {
    checkUnit(project, unit, findings, errorIndex)
    checkLayoutTree(project, unit, findings)
  }
  for (const page of project.pages) {
    checkPageLayout(project, page, findings)
    checkPageRouterExtras(project, page, findings)
    checkPageNode(project, page, page.root, false, findings)
    checkPageChainErrors(page, page.root, errorIndex, findings)
    checkPageTransactionStores(project, page, page.root, findings)
    checkPageFormsAndSlots(project, page, page.root, findings)
    checkPageAriaIdRefs(page, findings)
    checkPageAgents(page, findings)
    checkPageMajors(project, page, findings)
  }
  /** True when the strict metadata rules apply. */
  const strict = options?.strict === true || project.config.strictMetadata === true
  checkMetadataDiscipline(project, findings, { strict, appRoot: options?.appRoot })
  if (strict) {
    checkEscapeLeaves(project, findings)
    applyExemptions(project, findings)
  }
  const scope = options?.scope?.trim()
  if (scope === undefined || scope.length === 0) return findings
  return findings.filter((f) => {
    if (f.address !== undefined && (f.address === scope || f.address.startsWith(`${scope}#`))) {
      return true
    }
    if (scope.startsWith('page:')) {
      const pageId = scope.slice(5)
      return f.path === `pages/${pageId}.json` || f.address?.startsWith(`node:${pageId}/`) === true
    }
    const colon = scope.indexOf(':')
    if (colon > 0) {
      const id = scope.slice(colon + 1)
      return f.path.includes(`/${id}.`) || f.path.includes(`/${id}/`)
    }
    return false
  })
}
