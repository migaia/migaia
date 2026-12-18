/**
 * Relationship graph builder (`framework/graph-build.ts`): Walks scanned units and page trees using
 * O(1) Set lookups (`unit.exports`, `inScope`, `partEventSet`) and `<source>:<id>` part
 * resolution.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  extractUnitDescription,
  extractUnitTitle,
  resourceOpKind,
  streamTransportOf,
  type IColumnTemplateNode
} from './define.ts'
import { HostErrorCode } from './error-code.ts'
import { addFlowEdges, flowNodeFields } from './part-flow.ts'
import { toRepoRelativePath, type ILocation } from './loc.ts'
import {
  collectSlotContexts,
  fragmentTreePage,
  LAYOUT_PAGE_PREFIX,
  layoutPrimarySlot,
  layoutTreePage
} from './node-layout.ts'
import { FragmentSurroundings } from './fragment-surroundings.ts'
import {
  buildErrorCodeOwnerMap,
  buildResourceTagOwnerMap,
  errorCodeTargetKey,
  recordPageRouterEdges,
  walkBehaviorRefs,
  walkEventSteps,
  walkStepCondition
} from './graph-steps.ts'
import {
  nodeKey,
  STANDARD_DOM_EVENTS,
  type IEdge,
  type IEdgeType,
  type IGraph,
  type IGraphNode
} from './graph-types.ts'
import {
  chainOf,
  columnsOf,
  isBinding,
  isI18nRef,
  isItemRef,
  parseStoreRead,
  resolveHookUnit,
  resolvePartId,
  resolveStoreId,
  sectionStoresOf,
  unitKey,
  type IBinding,
  type IPage,
  type IPageNode,
  type IProject,
  type IUnit
} from './scan.ts'
import { agentEventsOf } from './page-agent.ts'
import { resolveProjectAlias } from './project-aliases.ts'
import { defaultRulesOf } from './define.ts'
import { ruleAt } from './rules-units.ts'
import { stylesOfClassName } from './style-units.ts'
import { hostErrorText } from './text.ts'

/**
 * Resolves a relative import specifier (or an aliased one already mapped to its absolute path) to
 * an existing absolute file path, if present on disk.
 */
function resolveLocalModule(fromDir: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) return undefined
  /** Candidate paths with and without TypeScript extensions. */
  const candidates = [
    resolve(fromDir, specifier),
    resolve(fromDir, `${specifier}.ts`),
    resolve(fromDir, `${specifier}.tsx`),
    resolve(fromDir, specifier, 'index.ts'),
    resolve(fromDir, specifier, 'index.tsx')
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

/** Resolves a part reference and records either the resolved edge or a missing/ambiguous problem. */
function addPartRef(
  project: IProject,
  edges: IEdge[],
  problems: string[],
  where: string,
  from: string,
  ref: string,
  type: 'instance-of' | 'uses-cell',
  label?: string
): IUnit | undefined {
  /** Resolution outcome for `<source>:<id>` or unqualified `<id>`. */
  const resolved = resolvePartId(project, ref)
  if (resolved.status === 'found') {
    edges.push({
      from,
      to: unitKey('part', resolved.unit.id),
      type,
      ...(label === undefined ? {} : { label })
    })
    return resolved.unit
  }
  if (resolved.status === 'ambiguous') {
    problems.push(`${where}: ${hostErrorText.ambiguousUnitId('part', ref, resolved.candidates)}`)
    return undefined
  }
  problems.push(`${where}: ${hostErrorText.unitNotFound('part', ref)}`)
  edges.push({ from, to: unitKey('part', ref), type, ...(label === undefined ? {} : { label }) })
  return undefined
}

/** Adds an edge to a non-part unit, recording a problem when the unit is missing or ambiguous. */
function addRef(
  project: IProject,
  edges: IEdge[],
  problems: string[],
  where: string,
  from: string,
  kind: string,
  id: string,
  type: IEdgeType,
  label?: string
): void {
  if (kind === 'store') {
    /** Store resolution outcome supporting library-qualified and unique unqualified store ids. */
    const resolved = resolveStoreId(project, id)
    if (resolved.status === 'found') {
      edges.push({
        from,
        to: unitKey('store', resolved.unit.id),
        type,
        ...(label === undefined ? {} : { label })
      })
      return
    }
    if (resolved.status === 'ambiguous') {
      problems.push(
        `${where}: [${HostErrorCode.AMBIGUOUS_UNIT_ID}] ${hostErrorText.ambiguousUnitId('store', id, resolved.candidates)}`
      )
      return
    }
    problems.push(`${where}: ${hostErrorText.unitNotFound('store', id)}`)
    edges.push({ from, to: unitKey('store', id), type, ...(label === undefined ? {} : { label }) })
    return
  }
  if (!project.units.has(unitKey(kind, id))) {
    problems.push(`${where}: ${hostErrorText.unitNotFound(kind, id)}`)
  }
  edges.push({ from, to: unitKey(kind, id), type, ...(label === undefined ? {} : { label }) })
}

/** True when a value or any nested plain object/array contains a `{ "$item": ... }` reference. */
function containsItemRef(value: unknown): boolean {
  if (isItemRef(value)) return true
  if (Array.isArray(value)) return value.some(containsItemRef)
  if (value !== null && typeof value === 'object') return Object.values(value).some(containsItemRef)
  return false
}

/** Keys a store binding defines; bounded by the binding contract, so a lookup is O(1). */
const STORE_BINDING_KEYS: ReadonlySet<string> = new Set(['store', 'select', 'key'])

/** Keys a derive binding defines; bounded by the binding contract, so a lookup is O(1). */
const DERIVE_BINDING_KEYS: ReadonlySet<string> = new Set(['derive', 'select', 'params'])

/**
 * Records a coded problem for every key of a store or derive binding that its kind does not define,
 * and for a store binding without a string `select`. Binding objects have a handful of keys, so the
 * scan is bounded by the binding contract.
 */
function checkUnitBindingShape(
  binding: Readonly<Record<string, unknown>>,
  kind: 'store' | 'derive',
  prop: string,
  where: string,
  problems: string[]
): void {
  /** Keys allowed for this binding kind. */
  const allowed = kind === 'store' ? STORE_BINDING_KEYS : DERIVE_BINDING_KEYS
  for (const key of Object.keys(binding)) {
    if (!allowed.has(key)) {
      problems.push(
        `${where}: [${HostErrorCode.BINDING_INVALID}] ${hostErrorText.bindingKeyUnknown(prop, kind, key)}`
      )
    }
  }
  if (kind === 'store' && typeof binding.select !== 'string') {
    problems.push(
      `${where}: [${HostErrorCode.BINDING_INVALID}] ${hostErrorText.bindingSelectMissing(prop, String(binding.store))}`
    )
  }
}

/** Records the edge of a rules binding, and a problem when the rule it selects does not exist. */
function bindRules(
  project: IProject,
  binding: { readonly rules: string; readonly select?: string },
  key: string,
  prop: string,
  where: string,
  edges: IEdge[],
  problems: string[]
): void {
  addRef(project, edges, problems, where, key, 'rules', binding.rules, 'reads', prop)
  /** Rules unit; a missing one is already reported. */
  const unit = project.units.get(unitKey('rules', binding.rules))
  if (unit?.config.kind !== 'rules' || binding.select === undefined) return
  if (ruleAt(unit.config, binding.select) === undefined)
    problems.push(
      `${where}: ${hostErrorText.unitNotFound('rules', `${binding.rules}#${binding.select}`)}`
    )
}

/**
 * Records the graph edge for one binding (using O(1) Set lookup for `inScope`). A derive binding
 * also records an edge for each param that is itself a binding, labelled `<prop>.<param>`.
 */
function bindEdge(
  project: IProject,
  binding: IBinding,
  key: string,
  prop: string,
  where: string,
  inScope: ReadonlySet<string>,
  inTemplate: boolean,
  edges: IEdge[],
  problems: string[]
): void {
  if ('store' in binding) {
    checkUnitBindingShape(binding, 'store', prop, where, problems)
    addRef(project, edges, problems, where, key, 'store', binding.store, 'reads', prop)
  } else if ('derive' in binding) {
    checkUnitBindingShape(binding, 'derive', prop, where, problems)
    addRef(project, edges, problems, where, key, 'derive', binding.derive, 'reads', prop)
    for (const [param, value] of Object.entries(binding.params ?? {})) {
      if (isBinding(value)) {
        bindEdge(
          project,
          value,
          key,
          `${prop}.${param}`,
          where,
          inScope,
          inTemplate,
          edges,
          problems
        )
      }
    }
  } else if ('resource' in binding) {
    /** Resource unit id before any `.op[.progress...]` path segments. */
    const resId = binding.resource.split('.')[0]
    /** Human-readable edge label including optional `select` path. */
    const label = binding.select
      ? `${prop} ← ${binding.resource}.${binding.select}`
      : `${prop} ← ${binding.resource}`
    addRef(project, edges, problems, where, key, 'resource', resId, 'reads', label)
  } else if ('rules' in binding) {
    bindRules(project, binding, key, prop, where, edges, problems)
  } else if (
    'hook' in binding ||
    '$route' in binding ||
    '$env' in binding ||
    '$asset' in binding ||
    '$field' in binding ||
    '$form' in binding
  ) {
    return
  } else if ('$t' in binding) {
    /** Message catalog namespace. */
    const ns = binding.$t.includes(':') ? binding.$t.split(':')[0] : 'common'
    addRef(project, edges, problems, where, key, 'messages', ns, 'uses-i18n', prop)
  } else if ('$item' in binding) {
    if (!inTemplate) problems.push(`${where}: binding "${prop}" uses $item outside a template`)
  } else {
    if (!inScope.has(binding.context)) {
      problems.push(`${where}: binds context "${binding.context}" but no ancestor provides it`)
    }
    addRef(
      project,
      edges,
      problems,
      where,
      key,
      'context',
      binding.context,
      'reads',
      `${prop} ← ${binding.field}`
    )
  }
}

/** Props and layout layer of a layout region, as stored on its graph node. */
function layoutRegionSettings(node: IPageNode): Pick<IGraphNode, 'props' | 'layout'> {
  return {
    ...(node.props === undefined ? {} : { props: node.props as Readonly<Record<string, unknown>> }),
    ...(node.layout === undefined
      ? {}
      : { layout: node.layout as Readonly<Record<string, unknown>> })
  }
}

/** Validates a column template subtree and records `uses-cell` edges from the owning table node. */
function walkTemplateNode(
  project: IProject,
  tpl: IColumnTemplateNode,
  ownerKey: string,
  where: string,
  label: string,
  edges: IEdge[],
  problems: string[]
): void {
  /** Diagnostic location for this column template node. */
  const tplWhere = `${where} › template "${tpl.id}"`
  /** Resolved part unit for the column template node. */
  const partUnit = addPartRef(
    project,
    edges,
    problems,
    tplWhere,
    ownerKey,
    tpl.part,
    'uses-cell',
    label
  )
  if (
    (tpl.children?.length ?? 0) > 0 &&
    partUnit?.config.kind === 'part' &&
    partUnit.config.container !== true
  ) {
    problems.push(`${tplWhere}: part "${tpl.part}" does not accept children`)
  }
  for (const child of tpl.children ?? [])
    walkTemplateNode(project, child, ownerKey, where, label, edges, problems)
}

/**
 * Walks one page node; `contexts` is the ancestor context Set, `inTemplate` is true inside a list
 * template.
 */
function walkNode(
  project: IProject,
  page: IPage,
  node: IPageNode,
  pointer: string,
  contexts: ReadonlySet<string>,
  inTemplate: boolean,
  errorOwners: ReadonlyMap<string, string>,
  resourceTagOwners: ReadonlyMap<string, readonly string[]>,
  nodes: IGraphNode[],
  edges: IEdge[],
  problems: string[]
): void {
  if (node.slot !== undefined) return
  /** Graph key of this page node. */
  const key = nodeKey(page.id, node.id)
  /** Human-readable diagnostic location. */
  const where = `${page.path} › ${node.id}`
  /** Exact JSON pointer location for this page node. */
  const ptrLoc = page.pointerLocs?.get(pointer)
  const nodeLoc: ILocation = {
    file: page.repoPath ?? page.path,
    line: ptrLoc?.line ?? 1,
    ...(ptrLoc?.column === undefined ? {} : { column: ptrLoc.column }),
    pointer
  }
  /**
   * Layout regions carry their props and layout layer so agents read a region's settings from the
   * graph. Page nodes do not: a prop edit on a page must leave `graph.json` unchanged, so dev
   * codegen rewrites only that page.
   */
  const settings = page.id.startsWith(LAYOUT_PAGE_PREFIX) ? layoutRegionSettings(node) : undefined
  /** Events handed to end-user agents. */
  const agentEvents = agentEventsOf(node)
  nodes.push({
    key,
    kind: 'node',
    id: `${page.id}/${node.id}`,
    path: page.path,
    loc: nodeLoc,
    ...settings,
    ...(agentEvents === undefined ? {} : { agentEvents }),
    ...(agentEvents === undefined || node.agent?.describe === undefined
      ? {}
      : { agentDescribe: node.agent.describe })
  })
  /** Resolved part unit for `node.part` (skipped for pure fragment references). */
  const partUnit =
    node.fragment !== undefined && (!node.part || node.part.length === 0)
      ? undefined
      : addPartRef(project, edges, problems, where, key, node.part, 'instance-of')
  /** Part config when resolved. */
  const part = partUnit?.config.kind === 'part' ? partUnit.config : undefined
  /** Ancestor context Set extended with `node.context` when provided. */
  const inScope: ReadonlySet<string> =
    node.context === undefined ? contexts : new Set([...contexts, node.context])
  if (node.context !== undefined)
    addRef(project, edges, problems, where, key, 'context', node.context, 'provides')
  for (const style of stylesOfClassName(project, node.className))
    edges.push({ from: key, to: style, type: 'styled-by' })
  if (node.form !== undefined)
    addRef(project, edges, problems, where, key, 'model', node.form.model, 'reads', 'form')
  if (node.form?.values !== undefined)
    bindEdge(
      project,
      node.form.values,
      key,
      'form.values',
      where,
      inScope,
      inTemplate,
      edges,
      problems
    )

  for (const storeId of sectionStoresOf(node)) {
    addRef(project, edges, problems, where, key, 'store', storeId, 'provides', 'section-store')
  }
  if (node.fragment !== undefined)
    edges.push({ from: key, to: `fragment:${node.fragment}`, type: 'uses-fragment' })
  // Slots of a fragment instance or a part node: a slotted node is contained like a child.
  for (const [slotName, slotOverride] of Object.entries(node.slots ?? {})) {
    if (node.fragment === undefined && part !== undefined && !(part.slots ?? []).includes(slotName))
      problems.push(
        `${where}: ${hostErrorText.undeclaredSlot(node.part, slotName, part.slots ?? [])}`
      )
    if (node.fragment !== undefined)
      edges.push({
        from: key,
        to: `slot:${node.fragment}#${slotName}`,
        type: 'fills-slot',
        label: slotName
      })
    if (
      slotOverride !== null &&
      typeof slotOverride === 'object' &&
      'id' in slotOverride &&
      typeof slotOverride.id === 'string' &&
      slotOverride.id.length > 0
    ) {
      edges.push({
        from: key,
        to: nodeKey(page.id, slotOverride.id),
        type: 'contains',
        label: slotName
      })
      walkNode(
        project,
        page,
        slotOverride as IPageNode,
        `${pointer}/slots/${slotName}`,
        inScope,
        inTemplate,
        errorOwners,
        resourceTagOwners,
        nodes,
        edges,
        problems
      )
    }
  }
  for (const h of node.hooks ?? []) {
    const resolvedHook = resolveHookUnit(project.units, h.use)
    addRef(
      project,
      edges,
      problems,
      where,
      key,
      'hook',
      resolvedHook ? resolvedHook.id : h.use,
      'uses-hook',
      h.as
    )
    if (h.enabled !== undefined && isBinding(h.enabled)) {
      bindEdge(
        project,
        h.enabled,
        key,
        `hook.${h.as}.enabled`,
        where,
        inScope,
        inTemplate,
        edges,
        problems
      )
    }
  }

  /** Shared step-walking context for conditions, events, and behavior refs. */
  const stepCtx = {
    project,
    key,
    where,
    inScope,
    inTemplate,
    errorOwners,
    resourceTagOwners,
    edges,
    problems,
    addRef,
    bindEdge
  }
  if (node.when !== undefined) walkStepCondition(stepCtx, node.when, 'when')
  if (node.boundary?.resetOn !== undefined) {
    for (const entry of node.boundary.resetOn) {
      if (isBinding(entry)) {
        bindEdge(
          project,
          entry,
          key,
          'boundary.resetOn',
          where,
          inScope,
          inTemplate,
          edges,
          problems
        )
      } else if (typeof entry === 'string' && entry.includes('.')) {
        const { store, field } = parseStoreRead(entry)
        if (project.units.has(unitKey('store', store))) {
          addRef(
            project,
            edges,
            problems,
            where,
            key,
            'store',
            store,
            'reads',
            `boundary.resetOn ← ${field ?? ''}`
          )
        }
      }
    }
  }
  if (node.template !== undefined) {
    bindEdge(
      project,
      node.template.rows,
      key,
      'template.rows',
      where,
      inScope,
      inTemplate,
      edges,
      problems
    )
  }

  for (const [prop, binding] of Object.entries(node.bind ?? {})) {
    if (part !== undefined && !(prop in part.props)) {
      problems.push(`${where}: part "${node.part}" has no prop "${prop}"`)
    }
    bindEdge(project, binding, key, prop, where, inScope, inTemplate, edges, problems)
  }
  for (const [name, value] of Object.entries(node.aria ?? {})) {
    if (isBinding(value))
      bindEdge(project, value, key, `aria-${name}`, where, inScope, inTemplate, edges, problems)
  }
  for (const [name, value] of Object.entries(node.data ?? {})) {
    if (isBinding(value))
      bindEdge(project, value, key, `data-${name}`, where, inScope, inTemplate, edges, problems)
  }

  /** O(1) Set of declared part events for this node's part. */
  const partEventSet = part ? new Set(part.events) : undefined
  for (const [event, wiring] of Object.entries(node.on ?? {})) {
    /** Event name stripped of optional `.native` suffix. */
    const baseEvent = event.endsWith('.native') ? event.slice(0, -7) : event
    /** Custom namespaced event (e.g. `studio:drop`). */
    const isCustom = baseEvent.includes(':')
    if (
      partEventSet !== undefined &&
      !partEventSet.has(baseEvent) &&
      !STANDARD_DOM_EVENTS.has(baseEvent) &&
      !isCustom
    ) {
      problems.push(`${where}: part "${node.part}" has no event "${event}"`)
    }
    const chain = chainOf(wiring)
    if (chain.enabled !== undefined && isBinding(chain.enabled)) {
      bindEdge(
        project,
        chain.enabled,
        key,
        `on.${event}.enabled`,
        where,
        inScope,
        inTemplate,
        edges,
        problems
      )
    }
    walkEventSteps(stepCtx, chain.steps, event)
  }
  if (node.behavior !== undefined) {
    walkBehaviorRefs(stepCtx, node)
  }
  if ((node.children?.length ?? 0) > 0 && part !== undefined && part.container !== true) {
    problems.push(`${where}: part "${node.part}" does not accept children`)
  }

  /** Table column definitions when present. */
  const cols = columnsOf(node)
  for (let i = 0; i < cols.length; i += 1) {
    const col = cols[i]
    const colLabel = col.field || col.header || String(i)
    if (col.format === 'custom' && !col.cell) {
      problems.push(
        `${where}: column "${colLabel}" has format "custom" but does not name a cell part`
      )
    }
    if (col.cell !== undefined) {
      const cellUnit = addPartRef(
        project,
        edges,
        problems,
        where,
        key,
        col.cell,
        'uses-cell',
        colLabel
      )
      if (cellUnit?.config.kind === 'part' && cellUnit.config.role !== 'cell') {
        problems.push(
          `${where}: column "${colLabel}" references part "${col.cell}" which does not declare role: 'cell'`
        )
      }
    }
    if (col.template !== undefined) {
      walkTemplateNode(
        project,
        col.template,
        key,
        `${where} › column "${colLabel}"`,
        `template:${colLabel}`,
        edges,
        problems
      )
    }
  }

  for (const [prop, value] of Object.entries(node.props ?? {})) {
    if (isI18nRef(value)) {
      const ns = value.$t.includes(':') ? value.$t.split(':')[0] : 'common'
      addRef(project, edges, problems, where, key, 'messages', ns, 'uses-i18n', prop)
    }
    if (!inTemplate && prop !== 'columns' && containsItemRef(value)) {
      problems.push(`${where}: prop "${prop}" uses $item outside a template`)
    }
  }
  if (!inTemplate) {
    for (const [name, value] of Object.entries(node.aria ?? {})) {
      if (containsItemRef(value))
        problems.push(`${where}: aria "${name}" uses $item outside a template`)
    }
  }

  /** Whether child nodes execute inside a list template scope. */
  const childInTemplate = inTemplate || node.template !== undefined
  const children = node.children ?? []
  for (let i = 0; i < children.length; i += 1) {
    walkNode(
      project,
      page,
      children[i],
      `${pointer}/children/${i}`,
      inScope,
      childInTemplate,
      errorOwners,
      resourceTagOwners,
      nodes,
      edges,
      problems
    )
  }
}

/**
 * Contexts in scope for the page content placed in each slot of `page`'s metadata-tree layout:
 * those provided on the layout nodes above that slot. Empty when the page has no such layout.
 */
function pageSlotContexts(project: IProject, page: IPage): Map<string, ReadonlySet<string>> {
  /** Contexts per slot name. */
  const out = new Map<string, ReadonlySet<string>>()
  if (page.layout === undefined) return out
  /** Layout unit of the page. */
  const unit = project.units.get(unitKey('layout', page.layout))
  if (unit === undefined || unit.config.kind !== 'layout' || unit.config.root === undefined)
    return out
  collectSlotContexts(unit.config.root as unknown as IPageNode, new Set(), out)
  return out
}

/** Contexts in scope for the page root: those of the layout's primary slot. */
function pageRootContexts(
  project: IProject,
  page: IPage,
  slotContexts: ReadonlyMap<string, ReadonlySet<string>>
): ReadonlySet<string> | undefined {
  if (page.layout === undefined) return undefined
  /** Layout unit of the page. */
  const unit = project.units.get(unitKey('layout', page.layout))
  if (unit === undefined || unit.config.kind !== 'layout') return undefined
  return slotContexts.get(layoutPrimarySlot(unit.config))
}

/**
 * Builds the graph and records metadata problems (unknown/ambiguous ids, props, events, missing
 * context).
 */
export function buildGraph(project: IProject): IGraph {
  /** Collected graph nodes. */
  const nodes: IGraphNode[] = []
  /** Collected graph edges. */
  const edges: IEdge[] = []
  /** Collected metadata problems. */
  const problems: string[] = []
  /** Helper and rules units by file, for recording the edges of runtime imports in O(1). */
  const importedByFile = new Map<string, IUnit>()
  /** O(1) map from declared application error code -> owning `errors:<id>` graph key. */
  const errorOwners = buildErrorCodeOwnerMap(project)
  /** O(1) map from resource cache tag -> owning resource unit ids. */
  const resourceTagOwners = buildResourceTagOwnerMap(project)

  for (const unit of project.units.values()) {
    if (unit.kind === 'helper' || unit.kind === 'rules')
      importedByFile.set(resolve(unit.file), unit)
  }

  for (const unit of project.units.values()) {
    const c = unit.config
    /** Primary material export name for this unit kind. */
    const material =
      c.kind === 'effect'
        ? c.run
        : c.kind === 'derive'
          ? c.compute
          : c.kind === 'part' || c.kind === 'layout'
            ? c.component
            : c.kind === 'hook'
              ? c.use
              : c.kind === 'messages'
                ? c.catalogs
                : undefined
    if (material !== undefined && !unit.exports.has(material)) {
      problems.push(
        `[${HostErrorCode.MATERIAL_MISSING}] ${hostErrorText.materialMissing(unit.path, 'material', material)}`
      )
    }
    if (c.kind === 'store') {
      if (c.emit !== undefined && c.source !== undefined)
        problems.push(hostErrorText.storeConflictEmitSource(unit.path))
      if (c.source !== undefined) {
        if (!unit.exports.has(c.source))
          problems.push(
            `[${HostErrorCode.MATERIAL_MISSING}] ${hostErrorText.materialMissing(unit.path, 'source', c.source)}`
          )
      } else if (c.initial === undefined || !unit.exports.has(c.initial)) {
        problems.push(
          `[${HostErrorCode.MATERIAL_MISSING}] ${hostErrorText.materialMissing(unit.path, 'initial', c.initial ?? '')}`
        )
      }
      if (c.reducer !== undefined && !unit.exports.has(c.reducer)) {
        problems.push(
          `[${HostErrorCode.MATERIAL_MISSING}] ${hostErrorText.materialMissing(unit.path, 'reducer', c.reducer)}`
        )
      }
    }
    if (c.kind === 'model') {
      if (c.validate !== undefined && !unit.exports.has(c.validate)) {
        problems.push(
          `[${HostErrorCode.MATERIAL_MISSING}] ${hostErrorText.materialMissing(unit.path, 'validate', c.validate)}`
        )
      }
      for (const [fieldName, fieldSpec] of Object.entries(c.fields)) {
        if (fieldSpec.validator !== undefined && !unit.exports.has(fieldSpec.validator)) {
          problems.push(
            `[${HostErrorCode.MATERIAL_MISSING}] ${hostErrorText.materialMissing(unit.path, `model field "${fieldName}" validator`, fieldSpec.validator)}`
          )
        }
      }
    }
    if (c.kind === 'helper' && c.exports !== undefined) {
      for (const exp of c.exports) {
        if (!unit.exports.has(exp))
          problems.push(
            `[${HostErrorCode.MATERIAL_MISSING}] ${hostErrorText.materialMissing(unit.path, 'export', exp)}`
          )
      }
    }
    /** Graph key of this unit. */
    const fromKey = unitKey(unit.kind, unit.id)
    /** Exact location of the unit's `defineXXX` or material export. */
    const unitFile = toRepoRelativePath(unit.file, project.root)
    const matLoc = material !== undefined ? unit.exportLocs?.get(material) : undefined
    const primaryLoc = matLoc ?? unit.defineLoc
    const unitLoc: ILocation = {
      file: unitFile,
      line: primaryLoc?.line ?? 1,
      ...(primaryLoc?.column === undefined ? {} : { column: primaryLoc.column })
    }
    /** Optional declared localized human title for this unit. */
    const unitTitle = extractUnitTitle(c as unknown as Readonly<Record<string, unknown>>)
    /** Optional declared localized human description for this unit. */
    const unitDescription = extractUnitDescription(
      c as unknown as Readonly<Record<string, unknown>>
    )
    nodes.push({
      key: fromKey,
      kind: unit.kind,
      id: unit.id,
      ...(unitTitle === undefined ? {} : { title: unitTitle }),
      ...(unitDescription === undefined ? {} : { description: unitDescription }),
      path: unit.path,
      loc: unitLoc,
      origin: unit.origin,
      ...(unit.source === undefined ? {} : { source: unit.source }),
      ...(unit.version === undefined ? {} : { version: unit.version }),
      ...(material ? { material } : {}),
      ...(c.kind === 'part' ? { propSpec: c.props } : {}),
      ...(c.kind === 'part' && c.slots !== undefined ? { slots: c.slots } : {}),
      ...(c.kind === 'flow' ? flowNodeFields(project, unit) : {})
    })
    if (c.kind === 'flow') addFlowEdges(project, unit, edges)

    if (c.kind === 'part') {
      for (const style of c.styles ?? [])
        addRef(project, edges, problems, unit.path, fromKey, 'style', style, 'styled-by')
      for (const [prop, spec] of Object.entries(c.props)) {
        /** Rules the prop follows on its own. */
        const rules = defaultRulesOf(spec)
        if (rules !== undefined)
          addRef(project, edges, problems, unit.path, fromKey, 'rules', rules, 'reads', prop)
      }
    }
    if (c.kind === 'derive') {
      for (const entry of c.reads) {
        const { store, field } = parseStoreRead(entry)
        addRef(project, edges, problems, unit.path, fromKey, 'store', store, 'reads', field)
      }
    }
    if (c.kind === 'effect') {
      for (const s of c.reads)
        addRef(project, edges, problems, unit.path, fromKey, 'store', s, 'reads')
      for (const s of c.writes)
        addRef(project, edges, problems, unit.path, fromKey, 'store', s, 'writes')
      for (const r of c.resources)
        addRef(project, edges, problems, unit.path, fromKey, 'resource', r, 'calls')
      for (const code of c.raises ?? []) {
        edges.push({
          from: fromKey,
          to: errorCodeTargetKey(errorOwners, code),
          type: 'raises',
          label: code
        })
      }
    }
    if (c.kind === 'errors') {
      for (const code of Object.keys(c.codes)) {
        nodes.push({
          key: `${fromKey}#${code}`,
          kind: 'error-code',
          id: `${unit.id}#${code}`,
          path: unit.path
        })
      }
    }
    if (c.kind === 'context') {
      for (const [field, src] of Object.entries(c.fields)) {
        addRef(project, edges, problems, unit.path, fromKey, 'store', src.store, 'reads', field)
      }
    }
    if (c.kind === 'resource') {
      /** Declared reads for O(1) operation kind lookups. */
      const readOps = new Set(c.reads ?? [])
      for (const [op, fn] of Object.entries(c.operations)) {
        if (!unit.exports.has(fn)) {
          problems.push(
            `[${HostErrorCode.MATERIAL_MISSING}] ${hostErrorText.materialMissing(unit.path, `operation "${op}"`, fn)}`
          )
        }
        const opKey = `${fromKey}#${op}`
        /** Stream settings when the operation is a stream. */
        const stream =
          c.streams !== undefined && Object.hasOwn(c.streams, op) ? c.streams[op] : undefined
        nodes.push({
          key: opKey,
          kind: 'resource-op',
          id: `${unit.id}#${op}`,
          path: unit.path,
          material: fn,
          origin: unit.origin,
          opKind: resourceOpKind(c, op, readOps),
          ...(stream === undefined
            ? {}
            : { fold: stream.fold, transport: streamTransportOf(stream) }),
          ...(stream?.invalidatesTags === undefined
            ? {}
            : { invalidatesTags: stream.invalidatesTags })
        })
        edges.push({ from: fromKey, to: opKey, type: 'has-operation', label: op })
      }
    }

    /** Record edges to any declared `helper` or `rules` unit imported at runtime. */
    const unitDir = dirname(unit.file)
    for (const specifier of unit.runtimeImports) {
      const targetFile = resolveLocalModule(
        unitDir,
        resolveProjectAlias(project.aliases, specifier) ?? specifier
      )
      if (targetFile === undefined) continue
      const imported = importedByFile.get(targetFile)
      if (imported !== undefined)
        edges.push({
          from: fromKey,
          to: unitKey(imported.kind, imported.id),
          type: imported.kind === 'rules' ? 'reads' : 'uses-helper'
        })
    }
  }

  /** Empty context scope set reused for top-level page, fragment, and layout roots. */
  const emptyScope: ReadonlySet<string> = new Set()
  /** Contexts the layout of each page provides to the page root. */
  const pageContexts = new Map<string, ReadonlySet<string>>()
  for (const page of project.pages) {
    const provided = pageRootContexts(project, page, pageSlotContexts(project, page))
    if (provided !== undefined) pageContexts.set(page.id, provided)
  }
  /** Rows and contexts every use of a fragment stands in. */
  const surroundings = new FragmentSurroundings(project, pageContexts)

  /** Emit fragment, declared slot nodes, and internal metadata trees from `project.fragments`. */
  for (const frag of project.fragments?.values() ?? []) {
    const fragKey = `fragment:${frag.id}`
    nodes.push({
      key: fragKey,
      kind: 'fragment',
      id: frag.id,
      path: frag.path,
      loc: { file: frag.path, line: 1, pointer: '/' },
      origin: frag.origin,
      ...(frag.source === undefined ? {} : { source: frag.source })
    })
    for (const slotName of Object.keys(frag.definition.slots ?? {})) {
      const slotKey = `slot:${frag.id}#${slotName}`
      nodes.push({
        key: slotKey,
        kind: 'slot',
        id: `${frag.id}#${slotName}`,
        path: frag.path,
        origin: frag.origin
      })
      edges.push({ from: fragKey, to: slotKey, type: 'contains', label: slotName })
    }
    /** The fragment tree as a page addressed `fragment:<id>`. */
    const syntheticPage = fragmentTreePage(frag)
    if (syntheticPage !== undefined) {
      const around = surroundings.of(frag.id)
      edges.push({
        from: fragKey,
        to: nodeKey(syntheticPage.id, syntheticPage.root.id),
        type: 'contains'
      })
      walkNode(
        project,
        syntheticPage,
        syntheticPage.root,
        '/root',
        around.contexts,
        frag.definition.maxDepth !== undefined || around.inRow,
        errorOwners,
        resourceTagOwners,
        nodes,
        edges,
        problems
      )
    }
  }

  /** Emit declared slot nodes and walk internal metadata trees of `defineLayout({ root })` units. */
  for (const unit of project.units.values()) {
    if (unit.config.kind !== 'layout') continue
    const layoutKey = unitKey('layout', unit.id)
    const slotNames = Array.isArray(unit.config.slots)
      ? unit.config.slots
      : unit.config.slots !== undefined
        ? Object.keys(unit.config.slots)
        : []
    for (const slotName of slotNames) {
      const slotKey = `slot:${layoutKey}#${slotName}`
      nodes.push({
        key: slotKey,
        kind: 'slot',
        id: `${unit.id}#${slotName}`,
        path: unit.path,
        loc: { file: unit.path, line: 1, pointer: `/slots/${slotName}` },
        origin: unit.origin
      })
      edges.push({ from: layoutKey, to: slotKey, type: 'contains', label: slotName })
    }
    /** The layout tree as a page addressed `layout:<id>`. */
    const syntheticPage = layoutTreePage(unit)
    if (syntheticPage !== undefined) {
      edges.push({
        from: layoutKey,
        to: nodeKey(syntheticPage.id, syntheticPage.root.id),
        type: 'contains'
      })
      walkNode(
        project,
        syntheticPage,
        syntheticPage.root,
        '/root',
        emptyScope,
        false,
        errorOwners,
        resourceTagOwners,
        nodes,
        edges,
        problems
      )
    }
  }

  for (const page of project.pages) {
    const pageLoc: ILocation = {
      file: page.repoPath ?? page.path,
      line: 1,
      pointer: '/'
    }
    nodes.push({ key: `page:${page.id}`, kind: 'page', id: page.id, path: page.path, loc: pageLoc })
    /** Contexts the page's layout provides to each slot. */
    const slotContexts = pageSlotContexts(project, page)
    edges.push({ from: `page:${page.id}`, to: nodeKey(page.id, page.root.id), type: 'contains' })
    if (page.layout !== undefined) {
      addRef(
        project,
        edges,
        problems,
        page.path,
        `page:${page.id}`,
        'layout',
        page.layout,
        'uses-layout'
      )
    }
    if (page.layoutSlots !== undefined) {
      for (const [slotName, override] of Object.entries(page.layoutSlots)) {
        if (page.layout !== undefined) {
          edges.push({
            from: `page:${page.id}`,
            to: `slot:${unitKey('layout', page.layout)}#${slotName}`,
            type: 'fills-slot',
            label: slotName
          })
        }
        if ('id' in override && typeof override.id === 'string' && override.id.length > 0) {
          walkNode(
            project,
            page,
            override,
            `/layoutSlots/${slotName}`,
            slotContexts.get(slotName) ?? emptyScope,
            false,
            errorOwners,
            resourceTagOwners,
            nodes,
            edges,
            problems
          )
        }
      }
    }
    if (page.onMount !== undefined)
      addRef(
        project,
        edges,
        problems,
        page.path,
        `page:${page.id}`,
        'effect',
        page.onMount,
        'on-mount'
      )
    recordPageRouterEdges(project, page, edges)
    walkNode(
      project,
      page,
      page.root,
      '/root',
      pageRootContexts(project, page, slotContexts) ?? emptyScope,
      false,
      errorOwners,
      resourceTagOwners,
      nodes,
      edges,
      problems
    )
  }
  return { nodes, edges, problems }
}
