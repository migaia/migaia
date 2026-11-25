/**
 * Agent & Developer Frontend App Point-Line-Surface Capability Graph (`@migaia/part-host/codegen`):
 *
 * - Points (点): every unit
 *   (`part`/`cell`/`store`/`derive`/`resource`/`effect`/`context`/`hook`/`hoc`/`messages`) and page
 *   `node`, with source path & exported symbol.
 * - Lines (线): every explicit dependency & causal edge (`reads`, `writes`, `calls`, `invalidates`,
 *   `provides`, `handled-by`, `instance-of`, `uses-cell`, `uses-hook`, `uses-hoc`, `uses-i18n`,
 *   `on-mount`).
 * - Surfaces (面): pages, context scopes, and O(V+E) indexed queries (`queryOverview`, `queryNode`,
 *   `queryPart`, `queryStore`, `queryContext`, `queryEvent`, `queryTrace`, `queryImpact`).
 */
import type { IColumnTemplateNode, IPartCodegenConfig } from './define.ts'
import {
  codegenUnitKey,
  isBuiltinStoreEngine,
  isCodegenBinding,
  isCodegenI18nRef,
  isCodegenItemRef,
  nodeColumnsOf,
  normalizeEventChain,
  resolveNodePartIds,
  resolvePageRoutes,
  type ICodegenBinding,
  type ICodegenCondition,
  type ICodegenPage,
  type ICodegenPageNode,
  type ICodegenProject,
  type IPageRouteMeta
} from './scan.ts'

/** Supported relationship edge types. */
export type ICodegenEdgeType =
  | 'reads'
  | 'writes'
  | 'calls'
  | 'provides'
  | 'handled-by'
  | 'instance-of'
  | 'on-mount'
  | 'route-parent'
  | 'route-guard'
  | 'reads-route'
  | 'uses-form'
  | 'uses-cell'
  | 'uses-hook'
  | 'uses-hoc'
  | 'uses-i18n'

/** One point in the capability graph. */
export type ICodegenGraphNode = {
  readonly key: string
  readonly kind: string
  readonly id: string
  readonly path: string
  readonly material?: string
  readonly library?: string
  readonly route?: string
}

/** One directed line in the capability graph. */
export type ICodegenEdge = {
  readonly from: string
  readonly to: string
  readonly type: ICodegenEdgeType
  readonly label?: string
}

/** Complete scanned capability graph. */
export type ICodegenGraph = {
  readonly nodes: readonly ICodegenGraphNode[]
  readonly edges: readonly ICodegenEdge[]
  readonly problems: readonly string[]
}

/** Standard DOM + observer events valid on any part without explicit re-declaration. */
export const CODEGEN_STANDARD_DOM_EVENTS = new Set([
  'click',
  'dblclick',
  'contextmenu',
  'mousedown',
  'mouseup',
  'mousemove',
  'mouseenter',
  'mouseleave',
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointerenter',
  'pointerleave',
  'keydown',
  'keyup',
  'input',
  'change',
  'focus',
  'blur',
  'submit',
  'scroll',
  'wheel',
  'dragstart',
  'drag',
  'dragenter',
  'dragover',
  'dragleave',
  'drop',
  'dragend',
  'touchstart',
  'touchmove',
  'touchend',
  'visible',
  'hidden',
  'reach-end',
  'resize',
  'mutate'
])

/** Standard dynamic layout props allowed in `bind` on any layout or container part. */
export const CODEGEN_DYNAMIC_LAYOUT_PROPS = new Set([
  'direction',
  'columns',
  'gap',
  'side',
  'layoutMode'
])

/** Canonical page node key: `node:<page>/<id>`. */
export function codegenNodeKey(page: string, id: string): string {
  return `node:${page}/${id}`
}

/** Active ancestor form scope propagated down page-node walks. */
type IActiveFormScope = {
  readonly ownerKey: string
  readonly formId: string
}

/** Per-node walk scope passed across recursive graph-building functions. */
type INodeWalkScope = {
  readonly page: ICodegenPage
  readonly routeInfo: IPageRouteMeta
  readonly contexts: readonly string[]
  readonly inTemplate: boolean
  readonly activeForm: IActiveFormScope | undefined
  readonly formsById: ReadonlyMap<string, string>
}

/** Mutable accumulator passed through graph-building walkers (avoids nested closures). */
type IGraphBuildCtx = {
  readonly project: ICodegenProject
  readonly nodes: ICodegenGraphNode[]
  readonly edges: ICodegenEdge[]
  readonly problems: string[]
}

/**
 * True when a resolved part accepts dynamic layout bindings (`direction`, `columns`, `gap`, `side`,
 * `layoutMode`).
 */
function isDynamicLayoutTarget(partId: string, config: IPartCodegenConfig): boolean {
  return config.library === 'layout' || config.container === true || partId.startsWith('layout:')
}

/** Adds an edge to a target unit and records a problem if the unit is missing. */
function pushUnitEdge(
  ctx: IGraphBuildCtx,
  where: string,
  from: string,
  kind: string,
  id: string,
  type: ICodegenEdgeType,
  label?: string
): void {
  /** Target canonical key. */
  const to = codegenUnitKey(kind, id)
  if (!ctx.project.units.has(to)) ctx.problems.push(`${where}: unknown ${kind} "${id}"`)
  ctx.edges.push({ from, to, type, ...(label === undefined ? {} : { label }) })
}

/** True when a value or nested plain object/array contains a `{ "$item": ... }` ref. */
function containsItemRef(value: unknown): boolean {
  if (isCodegenItemRef(value)) return true
  if (Array.isArray(value)) return value.some(containsItemRef)
  if (value !== null && typeof value === 'object') return Object.values(value).some(containsItemRef)
  return false
}

/** Records edges for a reactive binding. */
function recordBindingEdge(
  ctx: IGraphBuildCtx,
  binding: ICodegenBinding,
  fromKey: string,
  prop: string,
  where: string,
  scope: INodeWalkScope
): void {
  if ('store' in binding) {
    pushUnitEdge(ctx, where, fromKey, 'store', binding.store, 'reads', prop)
  } else if ('derive' in binding) {
    pushUnitEdge(ctx, where, fromKey, 'derive', binding.derive, 'reads', prop)
  } else if ('resource' in binding) {
    pushUnitEdge(
      ctx,
      where,
      fromKey,
      'resource',
      binding.resource.split('.')[0],
      'reads',
      `${prop} ← ${binding.resource}`
    )
  } else if ('queries' in binding) {
    /** Resource id and query group name parsed from `"<resource>.<group>"`. */
    const [resId, group] = binding.queries.split('.')
    pushUnitEdge(
      ctx,
      where,
      fromKey,
      'resource',
      resId,
      'reads',
      `${prop} ← queries:${binding.queries}`
    )
    /** Referenced resource unit config. */
    const resCfg = ctx.project.units.get(codegenUnitKey('resource', resId))?.config
    if (resCfg?.kind === 'resource' && (!group || !resCfg.queries || !(group in resCfg.queries))) {
      ctx.problems.push(`${where}: resource "${resId}" has no query group "${group ?? ''}"`)
    }
  } else if ('stream' in binding) {
    pushUnitEdge(
      ctx,
      where,
      fromKey,
      'resource',
      binding.stream.split('.')[0],
      'reads',
      `${prop} ← stream:${binding.stream}`
    )
  } else if ('hook' in binding) {
    return
  } else if ('$t' in binding) {
    /** Namespace parsed from `"ns:key"`. */
    const ns = binding.$t.includes(':') ? binding.$t.split(':')[0] : 'common'
    pushUnitEdge(ctx, where, fromKey, 'messages', ns, 'uses-i18n', prop)
  } else if ('$item' in binding) {
    if (!scope.inTemplate)
      ctx.problems.push(`${where}: binding "${prop}" uses $item outside a template`)
  } else if ('$route' in binding) {
    if (
      !scope.routeInfo.params.has(binding.$route) &&
      (scope.routeInfo.hasRoute || !scope.page.dynamic)
    ) {
      ctx.problems.push(
        `${where}: binding "${prop}" references undeclared route param "${binding.$route}"`
      )
    }
    ctx.edges.push({
      from: fromKey,
      to: `page:${scope.page.id}`,
      type: 'reads-route',
      label: `${prop} ← :${binding.$route}`
    })
  } else if ('$error' in binding) {
    if (binding.form !== undefined) {
      /** Enclosing inline form owner node key when `binding.form` targets an inline form id. */
      const inlineOwner = scope.formsById.get(binding.form)
      if (inlineOwner !== undefined) {
        ctx.edges.push({
          from: fromKey,
          to: inlineOwner,
          type: 'reads',
          label: `${prop} ← $error:${binding.$error}`
        })
      } else {
        pushUnitEdge(
          ctx,
          where,
          fromKey,
          'form',
          binding.form,
          'reads',
          `${prop} ← $error:${binding.$error}`
        )
      }
    } else if (scope.activeForm !== undefined) {
      ctx.edges.push({
        from: fromKey,
        to: scope.activeForm.ownerKey,
        type: 'reads',
        label: `${prop} ← $error:${binding.$error}`
      })
    } else {
      ctx.problems.push(`${where}: binding "${prop}" uses $error outside a form scope`)
    }
  } else if ('$valid' in binding) {
    if (binding.form !== undefined) {
      /** Enclosing inline form owner node key when `binding.form` targets an inline form id. */
      const inlineOwner = scope.formsById.get(binding.form)
      if (inlineOwner !== undefined) {
        ctx.edges.push({
          from: fromKey,
          to: inlineOwner,
          type: 'reads',
          label: `${prop} ← $valid`
        })
      } else {
        pushUnitEdge(ctx, where, fromKey, 'form', binding.form, 'reads', `${prop} ← $valid`)
      }
    } else if (scope.activeForm !== undefined) {
      ctx.edges.push({
        from: fromKey,
        to: scope.activeForm.ownerKey,
        type: 'reads',
        label: `${prop} ← $valid`
      })
    } else {
      ctx.problems.push(`${where}: binding "${prop}" uses $valid outside a form scope`)
    }
  } else {
    if (!scope.contexts.includes(binding.context))
      ctx.problems.push(`${where}: binds context "${binding.context}" but no ancestor provides it`)
    pushUnitEdge(
      ctx,
      where,
      fromKey,
      'context',
      binding.context,
      'reads',
      `${prop} ← ${binding.field}`
    )
  }
}

/** Walks condition predicates to record reactive read edges. */
function walkConditionEdges(
  ctx: IGraphBuildCtx,
  cond: ICodegenCondition,
  fromKey: string,
  where: string,
  scope: INodeWalkScope
): void {
  if (isCodegenBinding(cond)) {
    recordBindingEdge(ctx, cond, fromKey, 'when', where, scope)
    return
  }
  if ('$not' in cond) {
    walkConditionEdges(ctx, cond.$not, fromKey, where, scope)
  } else if ('$and' in cond) {
    for (const c of cond.$and) walkConditionEdges(ctx, c, fromKey, where, scope)
  } else if ('$or' in cond) {
    for (const c of cond.$or) walkConditionEdges(ctx, c, fromKey, where, scope)
  } else {
    /** Comparison operands. */
    const pair = '$eq' in cond ? cond.$eq : cond.$ne
    for (const side of pair) {
      if (isCodegenBinding(side)) recordBindingEdge(ctx, side, fromKey, 'when', where, scope)
    }
  }
}

/** Walks a column template subtree and records `uses-cell` edges. */
function walkColumnTemplate(
  ctx: IGraphBuildCtx,
  tpl: IColumnTemplateNode,
  ownerKey: string,
  where: string,
  label: string
): void {
  /** Diagnostic location for this template node. */
  const tplWhere = `${where} › template "${tpl.id}"`
  pushUnitEdge(ctx, tplWhere, ownerKey, 'part', tpl.part, 'uses-cell', label)
  /** Referenced part config. */
  const part = ctx.project.units.get(codegenUnitKey('part', tpl.part))?.config
  if ((tpl.children?.length ?? 0) > 0 && part?.kind === 'part' && part.container !== true)
    ctx.problems.push(`${tplWhere}: part "${tpl.part}" does not accept children`)
  for (const child of tpl.children ?? []) walkColumnTemplate(ctx, child, ownerKey, where, label)
}

/** Walks one page node and records all point/line metadata. */
function walkPageNode(
  ctx: IGraphBuildCtx,
  node: ICodegenPageNode,
  parentScope: INodeWalkScope
): void {
  /** Owning page metadata. */
  const page = parentScope.page
  /** Canonical key for this node. */
  const key = codegenNodeKey(page.id, node.id)
  /** Human-readable diagnostic path. */
  const where = `${page.path} › ${node.id}`
  ctx.nodes.push({ key, kind: 'node', id: `${page.id}/${node.id}`, path: page.path })

  /** Active context scopes including this node. */
  const inScope =
    node.context === undefined ? parentScope.contexts : [...parentScope.contexts, node.context]
  /** Active form scope for this node and its descendants. */
  const activeForm: IActiveFormScope | undefined =
    node.form !== undefined
      ? { ownerKey: key, formId: node.form.id ?? node.form.ref ?? node.id }
      : parentScope.activeForm
  /** Enclosing inline form id -> owner node key index. */
  let formsById = parentScope.formsById
  if (node.form !== undefined && activeForm !== undefined) {
    /** Extended inline form index for this subtree. */
    const nextForms = new Map(parentScope.formsById)
    nextForms.set(activeForm.formId, key)
    formsById = nextForms
  }
  /** Walk scope effective on this node. */
  const scope: INodeWalkScope = {
    page,
    routeInfo: parentScope.routeInfo,
    contexts: inScope,
    inTemplate: parentScope.inTemplate,
    activeForm,
    formsById
  }

  if (node.dynamicPart !== undefined) {
    recordBindingEdge(ctx, node.dynamicPart.source, key, 'dynamicPart.source', where, scope)
    if (!node.dynamicPart.fallback) {
      ctx.problems.push(`${where}: dynamicPart requires a fallback part`)
    }
    /** Deduplicated emitted target part ids for this dynamic switcher. */
    const emittedTargets = new Set<string>()
    for (const [caseKey, targetPartId] of Object.entries(node.dynamicPart.map)) {
      if (!targetPartId || emittedTargets.has(targetPartId)) continue
      emittedTargets.add(targetPartId)
      pushUnitEdge(ctx, where, key, 'part', targetPartId, 'instance-of', `dynamic:${caseKey}`)
    }
    if (node.dynamicPart.fallback && !emittedTargets.has(node.dynamicPart.fallback)) {
      emittedTargets.add(node.dynamicPart.fallback)
      pushUnitEdge(
        ctx,
        where,
        key,
        'part',
        node.dynamicPart.fallback,
        'instance-of',
        'dynamic:fallback'
      )
    }
  } else if (node.part === 'dynamic') {
    ctx.problems.push(`${where}: part "dynamic" requires a dynamicPart configuration`)
  } else {
    pushUnitEdge(ctx, where, key, 'part', node.part, 'instance-of')
  }

  /** Resolved concrete part configs referenced by this node (1 for static, N for dynamicPart). */
  const resolvedParts: { readonly id: string; readonly config: IPartCodegenConfig }[] = []
  for (const partId of resolveNodePartIds(node)) {
    /** Looked-up part config. */
    const cfg = ctx.project.units.get(codegenUnitKey('part', partId))?.config
    if (cfg?.kind === 'part') resolvedParts.push({ id: partId, config: cfg })
  }

  if (node.context !== undefined) pushUnitEdge(ctx, where, key, 'context', node.context, 'provides')

  if (node.form !== undefined) {
    if (node.form.ref !== undefined) {
      pushUnitEdge(ctx, where, key, 'form', node.form.ref, 'uses-form')
    }
    if (node.form.store !== undefined) {
      pushUnitEdge(ctx, where, key, 'store', node.form.store, 'writes', 'form.store')
    }
    if (node.form.onSubmit !== undefined) {
      pushUnitEdge(ctx, where, key, 'effect', node.form.onSubmit, 'handled-by', 'submit')
    }
  }

  for (const h of node.hooks ?? []) pushUnitEdge(ctx, where, key, 'hook', h.use, 'uses-hook', h.as)
  /** Deduplicated HOC ids from resolved parts and this node. */
  const hocSet = new Set<string>()
  for (const rp of resolvedParts) {
    for (const hocId of rp.config.hocs ?? []) hocSet.add(hocId)
  }
  for (const hocId of node.hocs ?? []) hocSet.add(hocId)
  for (const hocId of hocSet) pushUnitEdge(ctx, where, key, 'hoc', hocId, 'uses-hoc')

  if (node.when !== undefined) walkConditionEdges(ctx, node.when, key, where, scope)
  if (node.template !== undefined)
    recordBindingEdge(ctx, node.template.rows, key, 'template.rows', where, scope)

  for (const [prop, binding] of Object.entries(node.bind ?? {})) {
    if (resolvedParts.length > 0) {
      /** True when any target part declares `prop` or accepts dynamic layout props. */
      const propAllowed =
        resolvedParts.some((rp) => prop in rp.config.props) ||
        (CODEGEN_DYNAMIC_LAYOUT_PROPS.has(prop) &&
          resolvedParts.some((rp) => isDynamicLayoutTarget(rp.id, rp.config)))
      if (!propAllowed) {
        ctx.problems.push(`${where}: part "${node.part}" has no prop "${prop}"`)
      }
    }
    recordBindingEdge(ctx, binding, key, prop, where, scope)
  }
  for (const [name, value] of Object.entries(node.aria ?? {})) {
    if (isCodegenBinding(value)) recordBindingEdge(ctx, value, key, `aria-${name}`, where, scope)
  }
  for (const [name, value] of Object.entries(node.data ?? {})) {
    if (isCodegenBinding(value)) recordBindingEdge(ctx, value, key, `data-${name}`, where, scope)
  }
  for (const [event, wiring] of Object.entries(node.on ?? {})) {
    /** Event name without `.native` suffix. */
    const baseEvent = event.endsWith('.native') ? event.slice(0, -7) : event
    /** Namespaced custom events (e.g. `chart:click`) are always allowed. */
    const isCustom = baseEvent.includes(':')
    if (
      resolvedParts.length > 0 &&
      !resolvedParts.some((rp) => rp.config.events.includes(baseEvent)) &&
      !CODEGEN_STANDARD_DOM_EVENTS.has(baseEvent) &&
      !isCustom
    ) {
      ctx.problems.push(`${where}: part "${node.part}" has no event "${event}"`)
    }
    for (const step of normalizeEventChain(wiring).steps) {
      if ('effect' in step)
        pushUnitEdge(ctx, where, key, 'effect', step.effect, 'handled-by', event)
      else if ('set' in step)
        pushUnitEdge(
          ctx,
          where,
          key,
          'store',
          step.set.store,
          'writes',
          `${event} → ${step.set.select}`
        )
    }
  }

  if (
    (node.children?.length ?? 0) > 0 &&
    resolvedParts.length > 0 &&
    !resolvedParts.some((rp) => rp.config.container === true)
  ) {
    ctx.problems.push(`${where}: part "${node.part}" does not accept children`)
  }

  /** DataTable columns on this node, if any. */
  const cols = nodeColumnsOf(node)
  for (let i = 0; i < cols.length; i += 1) {
    /** Current column definition. */
    const col = cols[i]
    /** Column diagnostic label. */
    const colLabel = col.field || col.header || String(i)
    if (col.format === 'custom' && !col.cell)
      ctx.problems.push(
        `${where}: column "${colLabel}" has format "custom" but does not name a cell part`
      )
    if (col.cell !== undefined) {
      pushUnitEdge(ctx, where, key, 'part', col.cell, 'uses-cell', colLabel)
      /** Cell part config. */
      const cellCfg = ctx.project.units.get(codegenUnitKey('part', col.cell))?.config
      if (cellCfg?.kind === 'part' && cellCfg.role !== 'cell')
        ctx.problems.push(
          `${where}: column "${colLabel}" references part "${col.cell}" which does not declare role: 'cell'`
        )
    }
    if (col.template !== undefined)
      walkColumnTemplate(
        ctx,
        col.template,
        key,
        `${where} › column "${colLabel}"`,
        `template:${colLabel}`
      )
  }

  for (const [prop, value] of Object.entries(node.props ?? {})) {
    if (isCodegenI18nRef(value)) {
      /** Message namespace. */
      const ns = value.$t.includes(':') ? value.$t.split(':')[0] : 'common'
      pushUnitEdge(ctx, where, key, 'messages', ns, 'uses-i18n', prop)
    }
    if (!scope.inTemplate && prop !== 'columns' && containsItemRef(value))
      ctx.problems.push(`${where}: prop "${prop}" uses $item outside a template`)
  }
  if (!scope.inTemplate) {
    for (const [name, value] of Object.entries(node.aria ?? {})) {
      if (containsItemRef(value))
        ctx.problems.push(`${where}: aria "${name}" uses $item outside a template`)
    }
  }

  /** Walk scope passed to child nodes. */
  const childScope: INodeWalkScope = {
    page,
    routeInfo: scope.routeInfo,
    contexts: inScope,
    inTemplate: scope.inTemplate || node.template !== undefined,
    activeForm,
    formsById
  }
  for (const child of node.children ?? []) walkPageNode(ctx, child, childScope)
}

/** Builds the complete capability graph for a scanned project in O(V+E). */
export function buildCodegenGraph(project: ICodegenProject): ICodegenGraph {
  /** Shared graph accumulator. */
  const ctx: IGraphBuildCtx = { project, nodes: [], edges: [], problems: [] }

  for (const unit of project.units.values()) {
    /** Unit configuration. */
    const c = unit.config
    /** Primary exported material symbol name. */
    const material =
      c.kind === 'effect'
        ? c.run
        : c.kind === 'derive'
          ? c.compute
          : c.kind === 'part'
            ? c.component
            : c.kind === 'hook'
              ? c.use
              : c.kind === 'hoc'
                ? c.wrap
                : c.kind === 'messages'
                  ? c.catalogs
                  : undefined
    if (material !== undefined && !unit.exports.includes(material))
      ctx.problems.push(
        `${unit.path}: config names material "${material}" but the module does not export it`
      )
    if (
      c.kind === 'store' &&
      c.engine !== undefined &&
      !isBuiltinStoreEngine(c.engine) &&
      !unit.exports.includes(c.engine)
    )
      ctx.problems.push(
        `${unit.path}: store config names engine "${c.engine}" which is not exported`
      )
    if (c.kind === 'form' && c.validate !== undefined && !unit.exports.includes(c.validate))
      ctx.problems.push(
        `${unit.path}: form config names validator "${c.validate}" which is not exported`
      )

    /** Explicit or inferred library namespace for parts (`shadcn:button` -> `shadcn`). */
    const library =
      c.kind === 'part'
        ? (c.library ?? (unit.id.includes(':') ? unit.id.split(':')[0] : undefined))
        : undefined
    ctx.nodes.push({
      key: codegenUnitKey(unit.kind, unit.id),
      kind: unit.kind,
      id: unit.id,
      path: unit.path,
      ...(material ? { material } : {}),
      ...(library ? { library } : {})
    })

    if (c.kind === 'derive') {
      for (const s of c.reads)
        pushUnitEdge(ctx, unit.path, codegenUnitKey('derive', unit.id), 'store', s, 'reads')
    } else if (c.kind === 'effect') {
      for (const s of c.reads)
        pushUnitEdge(ctx, unit.path, codegenUnitKey('effect', unit.id), 'store', s, 'reads')
      for (const s of c.writes)
        pushUnitEdge(ctx, unit.path, codegenUnitKey('effect', unit.id), 'store', s, 'writes')
      for (const r of c.resources)
        pushUnitEdge(ctx, unit.path, codegenUnitKey('effect', unit.id), 'resource', r, 'calls')
    } else if (c.kind === 'context') {
      for (const [field, src] of Object.entries(c.fields))
        pushUnitEdge(
          ctx,
          unit.path,
          codegenUnitKey('context', unit.id),
          'store',
          src.store,
          'reads',
          field
        )
    } else if (c.kind === 'resource') {
      for (const [op, fn] of Object.entries(c.operations)) {
        if (!unit.exports.includes(fn))
          ctx.problems.push(`${unit.path}: operation "${op}" names "${fn}" which is not exported`)
      }
      for (const readOp of c.reads ?? []) {
        if (!(readOp in c.operations))
          ctx.problems.push(`${unit.path}: read "${readOp}" is not declared in operations`)
      }
      for (const [group, ops] of Object.entries(c.queries ?? {})) {
        for (const op of ops) {
          if (!(op in c.operations))
            ctx.problems.push(
              `${unit.path}: query group "${group}" references unknown operation "${op}"`
            )
        }
      }
    } else if (c.kind === 'form') {
      if (c.store !== undefined)
        pushUnitEdge(ctx, unit.path, codegenUnitKey('form', unit.id), 'store', c.store, 'writes')
      if (c.onSubmit !== undefined)
        pushUnitEdge(
          ctx,
          unit.path,
          codegenUnitKey('form', unit.id),
          'effect',
          c.onSubmit,
          'handled-by',
          'submit'
        )
    }
  }

  /** Page id set for O(1) parent-route resolution. */
  const pageIds = new Set(project.pages.map((p) => p.id))
  /** Precomputed route params and cycle flags per page in O(P). */
  const pageRoutes = resolvePageRoutes(project.pages)
  /** Empty initial inline form scope map. */
  const emptyForms = new Map<string, string>()

  for (const page of project.pages) {
    /** Canonical page key. */
    const pageKey = `page:${page.id}`
    /** Effective route metadata for this page. */
    const routeInfo = pageRoutes.get(page.id)!
    ctx.nodes.push({
      key: pageKey,
      kind: 'page',
      id: page.id,
      path: page.path,
      ...(page.route ? { route: page.route } : {})
    })
    if (page.parent !== undefined) {
      if (!pageIds.has(page.parent)) {
        ctx.problems.push(`${page.path}: unknown parent page "${page.parent}"`)
      } else if (routeInfo.hasCycle) {
        ctx.problems.push(`${page.path}: parent route cycle detected involving "${page.parent}"`)
      } else {
        ctx.edges.push({ from: pageKey, to: `page:${page.parent}`, type: 'route-parent' })
      }
    }
    if (page.guard !== undefined) {
      pushUnitEdge(ctx, page.path, pageKey, 'effect', page.guard, 'route-guard')
    }
    if (page.onMount !== undefined)
      pushUnitEdge(ctx, page.path, pageKey, 'effect', page.onMount, 'on-mount')
    walkPageNode(ctx, page.root, {
      page,
      routeInfo,
      contexts: [],
      inTemplate: false,
      activeForm: undefined,
      formsById: emptyForms
    })
  }

  return { nodes: ctx.nodes, edges: ctx.edges, problems: ctx.problems }
}

/** Pre-built O(V+E) adjacency indexes for linear-time Agent queries. */
type IGraphIndex = {
  readonly byKey: ReadonlyMap<string, ICodegenGraphNode>
  readonly out: ReadonlyMap<string, readonly ICodegenEdge[]>
  readonly inc: ReadonlyMap<string, readonly ICodegenEdge[]>
}

/** Builds node and adjacency indexes once per query. */
function indexCodegenGraph(graph: ICodegenGraph): IGraphIndex {
  /** Key -> node map. */
  const byKey = new Map<string, ICodegenGraphNode>()
  /** Outgoing adjacency map. */
  const out = new Map<string, ICodegenEdge[]>()
  /** Incoming adjacency map. */
  const inc = new Map<string, ICodegenEdge[]>()
  for (const n of graph.nodes) byKey.set(n.key, n)
  for (const e of graph.edges) {
    /** Existing outgoing list for `e.from`. */
    const outList = out.get(e.from)
    if (outList) outList.push(e)
    else out.set(e.from, [e])
    /** Existing incoming list for `e.to`. */
    const incList = inc.get(e.to)
    if (incList) incList.push(e)
    else inc.set(e.to, [e])
  }
  return { byKey, out, inc }
}

/** Compact point description returned by Agent graph queries. */
export type ICodegenPointSummary = {
  readonly key: string
  readonly kind?: string
  readonly id?: string
  readonly path?: string
  readonly material?: string
  readonly library?: string
  readonly route?: string
}

/** Formats a graph point with source path, symbol, library, and route metadata. */
function describePoint(idx: IGraphIndex, key: string): ICodegenPointSummary {
  /** Looked-up graph node. */
  const n = idx.byKey.get(key)
  return n
    ? {
        key: n.key,
        kind: n.kind,
        id: n.id,
        path: n.path,
        ...(n.material ? { material: n.material } : {}),
        ...(n.library ? { library: n.library } : {}),
        ...(n.route ? { route: n.route } : {})
      }
    : { key }
}

/** Full-app point/line/surface overview for Agent cold-start comprehension. */
export function queryOverview(graph: ICodegenGraph) {
  /** Unit points grouped by kind. */
  const pointsByKind: Record<
    string,
    { id: string; path: string; material?: string; library?: string }[]
  > = {}
  /** Page ids. */
  const pages: string[] = []
  /** Context ids. */
  const contexts: string[] = []
  /** Count of page-tree nodes. */
  let pageNodes = 0
  for (const n of graph.nodes) {
    if (n.kind === 'node') {
      pageNodes += 1
      continue
    }
    if (n.kind === 'page') pages.push(n.id)
    if (n.kind === 'context') contexts.push(n.id)
    /** Kind bucket. */
    const bucket = pointsByKind[n.kind] ?? (pointsByKind[n.kind] = [])
    bucket.push({
      id: n.id,
      path: n.path,
      ...(n.material ? { material: n.material } : {}),
      ...(n.library ? { library: n.library } : {})
    })
  }
  /** Edge counts by type. */
  const lines: Record<string, number> = {}
  for (const e of graph.edges) lines[e.type] = (lines[e.type] ?? 0) + 1
  return {
    summary: {
      totalNodes: graph.nodes.length,
      pageNodes,
      totalEdges: graph.edges.length,
      problems: graph.problems.length
    },
    surfaces: { pages, contexts },
    lines,
    points: pointsByKind,
    ...(graph.problems.length > 0 ? { problems: graph.problems } : {})
  }
}

/** Point localization for one page node: part source, inputs, hooks/hocs/cells/i18n, and events. */
export function queryNode(graph: ICodegenGraph, page: string, nodeId: string) {
  /** Graph adjacency index. */
  const idx = indexCodegenGraph(graph)
  /** Target node key. */
  const key = codegenNodeKey(page, nodeId)
  if (!idx.byKey.has(key)) return undefined
  /** Outgoing edges of this node. */
  const outgoing = idx.out.get(key) ?? []
  /** All part instantiation edges (1 for static part, N for `dynamicPart`). */
  const partEdges = outgoing.filter((e) => e.type === 'instance-of')
  /** Primary part instantiation edge. */
  const partEdge = partEdges[0]
  /** Dynamic target parts when this node uses `dynamicPart`. */
  const dynamicParts = partEdges.some((e) => e.label?.startsWith('dynamic:'))
    ? partEdges.map((e) => describePoint(idx, e.to))
    : undefined
  /** Direct reactive read edges. */
  const reads = outgoing.filter((e) => e.type === 'reads')
  /** Underlying stores reached through derives or contexts. */
  const indirectStores = reads
    .filter((e) => e.to.startsWith('derive:') || e.to.startsWith('context:'))
    .flatMap((e) =>
      (idx.out.get(e.to) ?? [])
        .filter((d) => d.type === 'reads')
        .map((d) => ({ via: e.to, target: describePoint(idx, d.to), label: d.label }))
    )
  return {
    node: describePoint(idx, key),
    part: partEdge ? describePoint(idx, partEdge.to) : undefined,
    ...(dynamicParts ? { dynamicParts } : {}),
    providesContext: outgoing
      .filter((e) => e.type === 'provides')
      .map((e) => describePoint(idx, e.to)),
    reads: reads.map((e) => ({ prop: e.label, target: describePoint(idx, e.to) })),
    indirectStores,
    hooks: outgoing
      .filter((e) => e.type === 'uses-hook')
      .map((e) => ({ as: e.label, hook: describePoint(idx, e.to) })),
    hocs: outgoing.filter((e) => e.type === 'uses-hoc').map((e) => describePoint(idx, e.to)),
    cells: outgoing
      .filter((e) => e.type === 'uses-cell')
      .map((e) => ({ column: e.label, part: describePoint(idx, e.to) })),
    i18n: outgoing
      .filter((e) => e.type === 'uses-i18n')
      .map((e) => ({ prop: e.label, messages: describePoint(idx, e.to) })),
    events: outgoing
      .filter((e) => e.type === 'handled-by' || e.type === 'writes')
      .map((e) => ({ event: e.label, kind: e.type, target: describePoint(idx, e.to) }))
  }
}

/** Component point localization: source/library, instances, and `uses-cell` usages. */
export function queryPart(graph: ICodegenGraph, partId: string) {
  /** Graph adjacency index. */
  const idx = indexCodegenGraph(graph)
  /** Canonical part key. */
  const key = codegenUnitKey('part', partId)
  if (!idx.byKey.has(key)) return undefined
  /** Incoming edges to this part. */
  const incoming = idx.inc.get(key) ?? []
  return {
    part: describePoint(idx, key),
    instances: incoming
      .filter((e) => e.type === 'instance-of')
      .map((e) => describePoint(idx, e.from)),
    usedAsCellIn: incoming
      .filter((e) => e.type === 'uses-cell')
      .map((e) => ({ column: e.label, owner: describePoint(idx, e.from) }))
  }
}

/** Store point query: direct/indirect readers and writers with triggering events. */
export function queryStore(graph: ICodegenGraph, store: string) {
  /** Graph adjacency index. */
  const idx = indexCodegenGraph(graph)
  /** Canonical store key. */
  const target = `store:${store}`
  /** Direct readers of the store. */
  const direct = (idx.inc.get(target) ?? []).filter((e) => e.type === 'reads')
  /** Readers mediated by a derive or context. */
  const indirect = direct
    .filter((e) => e.from.startsWith('derive:') || e.from.startsWith('context:'))
    .flatMap((e) =>
      (idx.inc.get(e.from) ?? [])
        .filter((r) => r.type === 'reads')
        .map((r) => ({ ...r, via: e.from }))
    )
  /** Writers and the events triggering them. */
  const writers = (idx.inc.get(target) ?? [])
    .filter((e) => e.type === 'writes')
    .map((w) =>
      w.from.startsWith('node:')
        ? { effect: `${w.from} (event step)`, triggeredBy: [w] }
        : {
            effect: w.from,
            triggeredBy: (idx.inc.get(w.from) ?? []).filter(
              (e) => e.type === 'handled-by' || e.type === 'on-mount'
            )
          }
    )
  return { store: target, readers: [...direct, ...indirect], writers }
}

/** Event query: all effects and direct store writes wired to `page/node.event`. */
export function queryEvent(graph: ICodegenGraph, page: string, node: string, event: string) {
  /** Graph adjacency index. */
  const idx = indexCodegenGraph(graph)
  /** Source page node key. */
  const from = codegenNodeKey(page, node)
  /** Outgoing edges of this node. */
  const outgoing = idx.out.get(from) ?? []
  /** Effect handlers bound to this event. */
  const effectEdges = outgoing.filter((e) => e.type === 'handled-by' && e.label === event)
  /** Direct store `set` steps bound to this event. */
  const writeEdges = outgoing.filter(
    (e) => e.type === 'writes' && e.label?.startsWith(`${event} →`)
  )
  if (effectEdges.length === 0 && writeEdges.length === 0) return undefined
  return {
    event: `${from}.${event}`,
    effects: effectEdges.map((e) => ({
      effect: describePoint(idx, e.to),
      touches: idx.out.get(e.to) ?? []
    })),
    directWrites: writeEdges.map((e) => ({ store: describePoint(idx, e.to), detail: e.label }))
  }
}

/** End-to-end causal trace from `page/node.event` to every downstream affected rendered node. */
export function queryTrace(graph: ICodegenGraph, page: string, node: string, event: string) {
  /** Graph adjacency index. */
  const idx = indexCodegenGraph(graph)
  /** Source page node key. */
  const from = codegenNodeKey(page, node)
  /** Outgoing edges of this node. */
  const outgoing = idx.out.get(from) ?? []
  /** Effect handlers bound to this event. */
  const effectEdges = outgoing.filter((e) => e.type === 'handled-by' && e.label === event)
  /** Direct store `set` steps bound to this event. */
  const directWrites = outgoing.filter(
    (e) => e.type === 'writes' && e.label?.startsWith(`${event} →`)
  )
  if (effectEdges.length === 0 && directWrites.length === 0) return undefined

  /** Mutated store keys. */
  const touchedStores = new Set<string>()
  /** Called resource keys. */
  const touchedResources = new Set<string>()
  /** Detailed effect steps. */
  const effects = effectEdges.map((e) => {
    /** Outgoing edges of this effect. */
    const outEdges = idx.out.get(e.to) ?? []
    for (const oe of outEdges) {
      if (oe.type === 'writes' && oe.to.startsWith('store:')) touchedStores.add(oe.to)
      if (oe.type === 'calls' && oe.to.startsWith('resource:')) touchedResources.add(oe.to)
    }
    return {
      effect: describePoint(idx, e.to),
      reads: outEdges.filter((oe) => oe.type === 'reads').map((oe) => describePoint(idx, oe.to)),
      writes: outEdges.filter((oe) => oe.type === 'writes').map((oe) => describePoint(idx, oe.to)),
      calls: outEdges.filter((oe) => oe.type === 'calls').map((oe) => describePoint(idx, oe.to))
    }
  })
  for (const w of directWrites) touchedStores.add(w.to)

  /** BFS queue over mutated stores and called resources. */
  const queue: string[] = [...touchedStores, ...touchedResources]
  /** Visited unit keys. */
  const seen = new Set<string>(queue)
  /** Downstream derives affected by this event. */
  const affectedDerives: ReturnType<typeof describePoint>[] = []
  /** Downstream contexts affected by this event. */
  const affectedContexts: ReturnType<typeof describePoint>[] = []
  /** Downstream rendered page nodes subscribed to affected state/resources. */
  const affectedNodes: {
    readonly node: ReturnType<typeof describePoint>
    readonly prop?: string
    readonly via: string
  }[] = []

  for (let head = 0; head < queue.length; head += 1) {
    /** Current mutated key. */
    const current = queue[head]
    for (const incEdge of idx.inc.get(current) ?? []) {
      if (incEdge.type !== 'reads') continue
      if (incEdge.from.startsWith('node:')) {
        affectedNodes.push({
          node: describePoint(idx, incEdge.from),
          prop: incEdge.label,
          via: current
        })
      } else if (!seen.has(incEdge.from)) {
        seen.add(incEdge.from)
        queue.push(incEdge.from)
        if (incEdge.from.startsWith('derive:'))
          affectedDerives.push(describePoint(idx, incEdge.from))
        else if (incEdge.from.startsWith('context:'))
          affectedContexts.push(describePoint(idx, incEdge.from))
      }
    }
  }

  return {
    trigger: { node: describePoint(idx, from), event },
    effects,
    directWrites: directWrites.map((w) => ({ store: describePoint(idx, w.to), label: w.label })),
    mutatedStores: [...touchedStores].map((k) => describePoint(idx, k)),
    calledResources: [...touchedResources].map((k) => describePoint(idx, k)),
    affectedDerives,
    affectedContexts,
    affectedNodes
  }
}

/** Blast-radius impact surface (`impact <kind:id>`) via O(V+E) reverse BFS. */
export function queryImpact(graph: ICodegenGraph, targetKey: string) {
  /** Graph adjacency index. */
  const idx = indexCodegenGraph(graph)
  if (!idx.byKey.has(targetKey)) return undefined
  /** Visited keys. */
  const seen = new Set<string>([targetKey])
  /** Reverse-BFS frontier. */
  const queue: { readonly key: string; readonly depth: number }[] = [{ key: targetKey, depth: 0 }]
  /** Direct dependents (depth 1). */
  const direct: {
    readonly unit: ReturnType<typeof describePoint>
    readonly edge: string
    readonly label?: string
  }[] = []
  /** Transitive dependents (depth >= 2). */
  const transitive: {
    readonly unit: ReturnType<typeof describePoint>
    readonly depth: number
    readonly via: string
    readonly edge: string
  }[] = []

  for (let head = 0; head < queue.length; head += 1) {
    /** Current frontier item. */
    const cur = queue[head]
    for (const e of idx.inc.get(cur.key) ?? []) {
      if (cur.depth === 0)
        direct.push({
          unit: describePoint(idx, e.from),
          edge: e.type,
          ...(e.label ? { label: e.label } : {})
        })
      if (seen.has(e.from)) continue
      seen.add(e.from)
      /** Depth of discovered dependent. */
      const nextDepth = cur.depth + 1
      if (nextDepth > 1)
        transitive.push({
          unit: describePoint(idx, e.from),
          depth: nextDepth,
          via: cur.key,
          edge: e.type
        })
      queue.push({ key: e.from, depth: nextDepth })
    }
  }

  return {
    target: describePoint(idx, targetKey),
    directCount: direct.length,
    transitiveCount: transitive.length,
    direct,
    transitive
  }
}

/** Context scope query: providers, backing store fields, and consumers. */
export function queryContext(graph: ICodegenGraph, context: string) {
  /** Graph adjacency index. */
  const idx = indexCodegenGraph(graph)
  /** Canonical context key. */
  const key = `context:${context}`
  return {
    context: describePoint(idx, key),
    providers: (idx.inc.get(key) ?? [])
      .filter((e) => e.type === 'provides')
      .map((e) => describePoint(idx, e.from)),
    fields: (idx.out.get(key) ?? []).filter((e) => e.type === 'reads'),
    consumers: (idx.inc.get(key) ?? []).filter((e) => e.type === 'reads')
  }
}
