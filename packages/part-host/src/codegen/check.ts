/**
 * AST contract checker (`@migaia/part-host/codegen`): Enforces Agent & developer authoring
 * standards by blocking hidden store/resource/effect imports, undeclared reads/writes/resource
 * calls, invalid `role: 'cell'` references, and misplaced `$item` refs.
 */
import { readFileSync } from 'node:fs'
import { parseSync } from 'oxc-parser'
import type { ICodegenFormField, IColumnTemplateNode } from './define.ts'
import {
  BUILTIN_CONTEXT_ENGINES,
  BUILTIN_RESOURCE_ENGINES,
  BUILTIN_ROUTER_ENGINES,
  BUILTIN_STORE_ENGINES,
  codegenUnitKey,
  isCodegenBinding,
  isCodegenItemRef,
  nodeColumnsOf,
  resolvePageRoutes,
  type ICodegenBinding,
  type ICodegenCondition,
  type ICodegenPage,
  type ICodegenPageNode,
  type ICodegenProject,
  type ICodegenUnit,
  type IPageRouteMeta
} from './scan.ts'

/** One static contract check finding. */
export type ICodegenFinding = {
  readonly level: 'error' | 'warning'
  readonly path: string
  readonly message: string
}

/** Store handle methods considered reads. */
const READ_METHODS = new Set(['get'])
/** Store handle methods considered writes. */
const WRITE_METHODS = new Set(['set', 'update', 'setField', 'patch', 'reset'])
/** Forbidden cross-unit import path segments that would hide graph edges. */
const HIDDEN_EDGE_PATTERN = /\/(stores|resources|effects)\//

/** Extracts a static property name from a MemberExpression AST node. */
function staticPropName(node: Record<string, unknown> | null | undefined): string | undefined {
  if (node?.type !== 'MemberExpression') return undefined
  /** Property AST node. */
  const prop = node.property as Record<string, unknown> | undefined
  if (!node.computed && prop?.type === 'Identifier') return String(prop.name)
  if (node.computed && prop?.type === 'Literal' && typeof prop.value === 'string') return prop.value
  return undefined
}

/** Recursively visits every AST node in a parsed module. */
function walkAst(node: unknown, visit: (n: Record<string, unknown>) => void): void {
  if (node === null || typeof node !== 'object') return
  /** Candidate AST record. */
  const rec = node as Record<string, unknown>
  if (typeof rec.type === 'string') visit(rec)
  for (const value of Object.values(rec)) {
    if (Array.isArray(value)) {
      for (const item of value) walkAst(item, visit)
    } else if (value && typeof value === 'object') {
      walkAst(value, visit)
    }
  }
}

/** Collects `ctx.stores.<s>.<method>` and `ctx.resources.<r>.<op>` accesses in an effect AST. */
function collectEffectUsage(program: unknown) {
  /** Aggregated store reads, store writes, and resource calls. */
  const used = { reads: new Set<string>(), writes: new Set<string>(), resources: new Set<string>() }
  walkAst(program, (n) => {
    if (n.type !== 'MemberExpression') return
    /** Parent member expression (`ctx.stores.<s>` or `ctx.resources.<r>`). */
    const inner = n.object as Record<string, unknown> | undefined
    /** Group name (`stores` or `resources`). */
    const group = staticPropName(inner?.object as Record<string, unknown> | undefined)
    /** Store or resource identifier. */
    const target = staticPropName(inner)
    /** Method name on the handle. */
    const method = staticPropName(n)
    if (group === 'stores' && target !== undefined && method !== undefined) {
      if (READ_METHODS.has(method)) used.reads.add(target)
      else if (WRITE_METHODS.has(method)) used.writes.add(target)
    }
    if (group === 'resources' && target !== undefined) used.resources.add(target)
  })
  return used
}

/** Per-node form scope passed during static page checks. */
type ICheckFormScope = {
  readonly inForm: boolean
  readonly inlineFormIds: ReadonlySet<string>
}

/** Validates declared form field names, regex patterns, `matchField`, and `when` references. */
function checkFormFields(
  fields: readonly ICodegenFormField[],
  path: string,
  where: string,
  findings: ICodegenFinding[]
): void {
  /** Field names declared in this form for O(1) lookup. */
  const names = new Set<string>()
  for (const field of fields) {
    if (!field.name) {
      findings.push({ level: 'error', path, message: `${where}: form field requires a name` })
      continue
    }
    if (names.has(field.name)) {
      findings.push({
        level: 'error',
        path,
        message: `${where}: duplicate form field "${field.name}"`
      })
    }
    names.add(field.name)
  }

  for (const field of fields) {
    if (field.when && !names.has(field.when.field)) {
      findings.push({
        level: 'error',
        path,
        message: `${where}: form field "${field.name}" when references unknown field "${field.when.field}"`
      })
    }
    /** Optional validation rules on this field. */
    const rules = field.rules
    if (!rules) continue
    if (rules.pattern !== undefined) {
      /** Raw regex source string. */
      const patternText = typeof rules.pattern === 'string' ? rules.pattern : rules.pattern.value
      try {
        void new RegExp(patternText)
      } catch {
        findings.push({
          level: 'error',
          path,
          message: `${where}: form field "${field.name}" has invalid regex pattern "${patternText}"`
        })
      }
    }
    if (rules.matchField !== undefined) {
      /** Target field name for equality match. */
      const target =
        typeof rules.matchField === 'string' ? rules.matchField : rules.matchField.field
      if (!names.has(target)) {
        findings.push({
          level: 'error',
          path,
          message: `${where}: form field "${field.name}" matchField references unknown field "${target}"`
        })
      }
    }
  }
}

/** Validates project-level `engines` declarations in `part.project.json`. */
function checkProjectEngines(project: ICodegenProject, findings: ICodegenFinding[]): void {
  /** Project engine configuration, if declared. */
  const engines = project.info.engines
  if (!engines) return
  if (engines.router !== undefined && !BUILTIN_ROUTER_ENGINES.has(engines.router)) {
    findings.push({
      level: 'error',
      path: 'part.project.json',
      message: `invalid router engine "${engines.router}" (expected builtin, tanstack, or react-router)`
    })
  }
  if (engines.context !== undefined && !BUILTIN_CONTEXT_ENGINES.has(engines.context)) {
    findings.push({
      level: 'error',
      path: 'part.project.json',
      message: `invalid context engine "${engines.context}" (expected react or tanstack)`
    })
  }
  if (engines.store !== undefined && !BUILTIN_STORE_ENGINES.has(engines.store)) {
    findings.push({
      level: 'error',
      path: 'part.project.json',
      message: `invalid store engine "${engines.store}" (expected builtin, zustand, or jotai)`
    })
  }
  if (engines.resource !== undefined && !BUILTIN_RESOURCE_ENGINES.has(engines.resource)) {
    findings.push({
      level: 'error',
      path: 'part.project.json',
      message: `invalid resource engine "${engines.resource}" (expected builtin, tanstack, or ahooks)`
    })
  }
}

/** Validates one reactive binding for `$route`, `$error`, `$valid`, and `queries` contracts. */
function checkBinding(
  project: ICodegenProject,
  page: ICodegenPage,
  routeInfo: IPageRouteMeta,
  binding: ICodegenBinding,
  where: string,
  prop: string,
  formScope: ICheckFormScope,
  findings: ICodegenFinding[]
): void {
  if ('queries' in binding) {
    /** Resource id and query group name. */
    const [resId, group] = binding.queries.split('.')
    /** Resource unit lookup. */
    const resUnit = project.units.get(codegenUnitKey('resource', resId))
    if (!resUnit || resUnit.config.kind !== 'resource') {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: binding "${prop}" references unknown resource "${resId}"`
      })
    } else if (!group || !resUnit.config.queries || !(group in resUnit.config.queries)) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: binding "${prop}" references unknown query group "${group ?? ''}" on resource "${resId}"`
      })
    }
  } else if ('$route' in binding) {
    if (!routeInfo.params.has(binding.$route) && (routeInfo.hasRoute || !page.dynamic)) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: binding "${prop}" references undeclared route param "${binding.$route}"`
      })
    }
  } else if ('$error' in binding) {
    if (binding.form !== undefined) {
      if (
        !formScope.inlineFormIds.has(binding.form) &&
        !project.units.has(codegenUnitKey('form', binding.form))
      ) {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: binding "${prop}" references unknown form "${binding.form}"`
        })
      }
    } else if (!formScope.inForm) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: binding "${prop}" uses $error outside a form scope`
      })
    }
  } else if ('$valid' in binding) {
    if (binding.form !== undefined) {
      if (
        !formScope.inlineFormIds.has(binding.form) &&
        !project.units.has(codegenUnitKey('form', binding.form))
      ) {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: binding "${prop}" references unknown form "${binding.form}"`
        })
      }
    } else if (!formScope.inForm) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: binding "${prop}" uses $valid outside a form scope`
      })
    }
  }
}

/** Walks a `when` condition tree to validate every nested reactive binding. */
function checkConditionBindings(
  project: ICodegenProject,
  page: ICodegenPage,
  routeInfo: IPageRouteMeta,
  cond: ICodegenCondition,
  where: string,
  formScope: ICheckFormScope,
  findings: ICodegenFinding[]
): void {
  if (isCodegenBinding(cond)) {
    checkBinding(project, page, routeInfo, cond, where, 'when', formScope, findings)
    return
  }
  if ('$not' in cond) {
    checkConditionBindings(project, page, routeInfo, cond.$not, where, formScope, findings)
  } else if ('$and' in cond) {
    for (const c of cond.$and)
      checkConditionBindings(project, page, routeInfo, c, where, formScope, findings)
  } else if ('$or' in cond) {
    for (const c of cond.$or)
      checkConditionBindings(project, page, routeInfo, c, where, formScope, findings)
  } else {
    /** Comparison operands. */
    const pair = '$eq' in cond ? cond.$eq : cond.$ne
    for (const side of pair) {
      if (isCodegenBinding(side))
        checkBinding(project, page, routeInfo, side, where, 'when', formScope, findings)
    }
  }
}

/**
 * Checks one local unit source file for hidden imports and effect/resource/form contract
 * compliance.
 */
function checkUnit(
  project: ICodegenProject,
  unit: ICodegenUnit,
  findings: ICodegenFinding[]
): void {
  if (unit.config.kind === 'resource') {
    for (const readOp of unit.config.reads ?? []) {
      if (!(readOp in unit.config.operations)) {
        findings.push({
          level: 'error',
          path: unit.path,
          message: `read "${readOp}" is not declared in operations`
        })
      }
    }
    for (const [group, ops] of Object.entries(unit.config.queries ?? {})) {
      for (const op of ops) {
        if (!(op in unit.config.operations)) {
          findings.push({
            level: 'error',
            path: unit.path,
            message: `query group "${group}" references unknown operation "${op}"`
          })
        }
      }
    }
  } else if (unit.config.kind === 'form') {
    checkFormFields(unit.config.fields, unit.path, `form "${unit.id}"`, findings)
    if (
      unit.config.store !== undefined &&
      !project.units.has(codegenUnitKey('store', unit.config.store))
    ) {
      findings.push({
        level: 'error',
        path: unit.path,
        message: `form "${unit.id}" references unknown store "${unit.config.store}"`
      })
    }
    if (
      unit.config.onSubmit !== undefined &&
      !project.units.has(codegenUnitKey('effect', unit.config.onSubmit))
    ) {
      findings.push({
        level: 'error',
        path: unit.path,
        message: `form "${unit.id}" references unknown onSubmit effect "${unit.config.onSubmit}"`
      })
    }
  }

  if (!unit.file) return
  /** Raw source text. */
  const source = readFileSync(unit.file, 'utf8')
  /** Parsed OXC AST. */
  const { program, errors } = parseSync(unit.file, source)
  if (errors.length > 0) {
    findings.push({ level: 'error', path: unit.path, message: `parse error: ${errors[0].message}` })
    return
  }

  if (
    unit.kind === 'effect' ||
    unit.kind === 'derive' ||
    unit.kind === 'part' ||
    unit.kind === 'hook' ||
    unit.kind === 'hoc'
  ) {
    for (const stmt of (program as unknown as { body: Record<string, unknown>[] }).body) {
      if (stmt.type === 'ImportDeclaration' && stmt.importKind !== 'type') {
        /** Import specifier string. */
        const spec = String((stmt.source as { value?: string } | undefined)?.value ?? '')
        if (HIDDEN_EDGE_PATTERN.test(`/${spec}`)) {
          findings.push({
            level: 'error',
            path: unit.path,
            message: `imports "${spec}" directly; declare it in the config and use the injected context instead`
          })
        }
      }
    }
  }

  if (unit.config.kind !== 'effect') return
  /** Effect configuration. */
  const c = unit.config
  /** Observed effect context accesses. */
  const used = collectEffectUsage(program)
  for (const s of used.reads) {
    if (!c.reads.includes(s) && !c.writes.includes(s))
      findings.push({
        level: 'error',
        path: unit.path,
        message: `reads store "${s}" but does not declare it`
      })
  }
  for (const s of used.writes) {
    if (!c.writes.includes(s))
      findings.push({
        level: 'error',
        path: unit.path,
        message: `writes store "${s}" but does not declare it in writes`
      })
  }
  for (const r of used.resources) {
    if (!c.resources.includes(r))
      findings.push({
        level: 'error',
        path: unit.path,
        message: `calls resource "${r}" but does not declare it`
      })
  }
  for (const s of c.reads) {
    if (!used.reads.has(s) && !used.writes.has(s))
      findings.push({
        level: 'warning',
        path: unit.path,
        message: `declares read of store "${s}" but never uses it`
      })
  }
  for (const s of c.writes) {
    if (!used.writes.has(s))
      findings.push({
        level: 'warning',
        path: unit.path,
        message: `declares write of store "${s}" but never writes it`
      })
  }
  for (const r of c.resources) {
    if (!used.resources.has(r))
      findings.push({
        level: 'warning',
        path: unit.path,
        message: `declares resource "${r}" but never calls it`
      })
  }
}

/** True when a value or nested plain object/array contains a `{ "$item": ... }` ref. */
function hasItemRef(value: unknown): boolean {
  if (isCodegenItemRef(value)) return true
  if (Array.isArray(value)) return value.some(hasItemRef)
  if (value !== null && typeof value === 'object') return Object.values(value).some(hasItemRef)
  return false
}

/** Checks a column template subtree for valid parts and container constraints. */
function checkColumnTemplate(
  project: ICodegenProject,
  pagePath: string,
  where: string,
  tpl: IColumnTemplateNode,
  findings: ICodegenFinding[]
): void {
  /** Referenced part unit. */
  const unit = project.units.get(codegenUnitKey('part', tpl.part))
  if (!unit || unit.config.kind !== 'part') {
    findings.push({
      level: 'error',
      path: pagePath,
      message: `${where} › template "${tpl.id}": unknown part "${tpl.part}"`
    })
  } else if ((tpl.children?.length ?? 0) > 0 && unit.config.container !== true) {
    findings.push({
      level: 'error',
      path: pagePath,
      message: `${where} › template "${tpl.id}": part "${tpl.part}" does not accept children`
    })
  }
  for (const child of tpl.children ?? [])
    checkColumnTemplate(project, pagePath, where, child, findings)
}

/** Checks one page node for hook/HOC/cell/dynamicPart/form/route contracts and `$item` scoping. */
function checkPageNode(
  project: ICodegenProject,
  page: ICodegenPage,
  routeInfo: IPageRouteMeta,
  node: ICodegenPageNode,
  inTemplate: boolean,
  formScope: ICheckFormScope,
  findings: ICodegenFinding[]
): void {
  /** Diagnostic label for this node. */
  const where = `node "${node.id}"`
  /** Form scope active on this node and its descendants. */
  let nextFormScope = formScope
  if (node.form !== undefined) {
    /** Extended inline form id set including this node's form id. */
    const nextIds = new Set(formScope.inlineFormIds)
    nextIds.add(node.form.id ?? node.form.ref ?? node.id)
    nextFormScope = { inForm: true, inlineFormIds: nextIds }
  }

  if (node.dynamicPart !== undefined) {
    checkBinding(
      project,
      page,
      routeInfo,
      node.dynamicPart.source,
      where,
      'dynamicPart.source',
      nextFormScope,
      findings
    )
    if (!node.dynamicPart.fallback) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: dynamicPart requires a fallback part`
      })
    } else if (!project.units.has(codegenUnitKey('part', node.dynamicPart.fallback))) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: dynamicPart fallback references unknown part "${node.dynamicPart.fallback}"`
      })
    }
    for (const [caseKey, targetPart] of Object.entries(node.dynamicPart.map)) {
      if (!project.units.has(codegenUnitKey('part', targetPart))) {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: dynamicPart map["${caseKey}"] references unknown part "${targetPart}"`
        })
      }
    }
  } else if (node.part === 'dynamic') {
    findings.push({
      level: 'error',
      path: page.path,
      message: `${where}: part "dynamic" requires a dynamicPart configuration`
    })
  }

  if (node.form !== undefined) {
    if (node.form.ref !== undefined && !project.units.has(codegenUnitKey('form', node.form.ref))) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: form ref references unknown form "${node.form.ref}"`
      })
    }
    if (
      node.form.store !== undefined &&
      !project.units.has(codegenUnitKey('store', node.form.store))
    ) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: form references unknown store "${node.form.store}"`
      })
    }
    if (
      node.form.onSubmit !== undefined &&
      !project.units.has(codegenUnitKey('effect', node.form.onSubmit))
    ) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: form onSubmit references unknown effect "${node.form.onSubmit}"`
      })
    }
    if (node.form.fields !== undefined) {
      checkFormFields(node.form.fields, page.path, where, findings)
    }
  }

  for (const h of node.hooks ?? []) {
    if (!project.units.has(codegenUnitKey('hook', h.use)))
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: unknown hook "${h.use}"`
      })
  }
  for (const hocId of node.hocs ?? []) {
    if (!project.units.has(codegenUnitKey('hoc', hocId)))
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where}: unknown hoc "${hocId}"`
      })
  }

  if (node.when !== undefined) {
    checkConditionBindings(project, page, routeInfo, node.when, where, nextFormScope, findings)
  }
  if (node.template !== undefined) {
    checkBinding(
      project,
      page,
      routeInfo,
      node.template.rows,
      where,
      'template.rows',
      nextFormScope,
      findings
    )
  }
  for (const [prop, binding] of Object.entries(node.bind ?? {})) {
    checkBinding(project, page, routeInfo, binding, where, prop, nextFormScope, findings)
  }
  for (const [name, value] of Object.entries(node.aria ?? {})) {
    if (isCodegenBinding(value)) {
      checkBinding(project, page, routeInfo, value, where, `aria-${name}`, nextFormScope, findings)
    }
  }
  for (const [name, value] of Object.entries(node.data ?? {})) {
    if (isCodegenBinding(value)) {
      checkBinding(project, page, routeInfo, value, where, `data-${name}`, nextFormScope, findings)
    }
  }

  if (!inTemplate) {
    for (const [prop, value] of Object.entries(node.props ?? {})) {
      if (prop !== 'columns' && hasItemRef(value))
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: prop "${prop}" uses $item outside a template`
        })
    }
    for (const [prop, value] of Object.entries(node.bind ?? {})) {
      if (hasItemRef(value))
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: bind "${prop}" uses $item outside a template`
        })
    }
    for (const [name, value] of Object.entries(node.aria ?? {})) {
      if (hasItemRef(value))
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where}: aria "${name}" uses $item outside a template`
        })
    }
  }

  /** DataTable columns on this node. */
  const cols = nodeColumnsOf(node)
  for (let i = 0; i < cols.length; i += 1) {
    /** Current column definition. */
    const col = cols[i]
    /** Column diagnostic name. */
    const colLabel = col.field || col.header || String(i)
    if (col.format === 'custom' && !col.cell) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `${where} › column "${colLabel}": format "custom" requires a cell part id`
      })
    }
    if (col.cell !== undefined) {
      /** Referenced cell part unit. */
      const cellUnit = project.units.get(codegenUnitKey('part', col.cell))
      if (!cellUnit || cellUnit.config.kind !== 'part') {
        findings.push({
          level: 'error',
          path: page.path,
          message: `${where} › column "${colLabel}": unknown cell part "${col.cell}"`
        })
      } else if (cellUnit.config.role !== 'cell') {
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
      checkColumnTemplate(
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
    checkPageNode(project, page, routeInfo, child, childInTemplate, nextFormScope, findings)
}

/** Runs static contract checks over every local unit and page in a scanned project. */
export function checkCodegenProject(project: ICodegenProject): ICodegenFinding[] {
  /** Collected findings. */
  const findings: ICodegenFinding[] = []
  checkProjectEngines(project, findings)
  for (const unit of project.units.values()) checkUnit(project, unit, findings)
  /** Page id set for O(1) parent checks. */
  const pageIds = new Set(project.pages.map((p) => p.id))
  /** Precomputed route metadata per page in O(P). */
  const pageRoutes = resolvePageRoutes(project.pages)
  /** Empty initial form scope for page roots. */
  const rootFormScope: ICheckFormScope = { inForm: false, inlineFormIds: new Set<string>() }
  for (const page of project.pages) {
    /** Route metadata for this page. */
    const routeInfo = pageRoutes.get(page.id)!
    if (page.parent !== undefined) {
      if (!pageIds.has(page.parent)) {
        findings.push({
          level: 'error',
          path: page.path,
          message: `unknown parent page "${page.parent}"`
        })
      } else if (routeInfo.hasCycle) {
        findings.push({
          level: 'error',
          path: page.path,
          message: `parent route cycle detected involving "${page.parent}"`
        })
      }
    }
    if (page.guard !== undefined && !project.units.has(codegenUnitKey('effect', page.guard))) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `unknown route guard effect "${page.guard}"`
      })
    }
    checkPageNode(project, page, routeInfo, page.root, false, rootFormScope, findings)
  }
  return findings
}
