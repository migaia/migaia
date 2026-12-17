/**
 * Graph edge helpers for event-chain control flow error edges, and route extras
 * (`framework/graph-steps.ts`). Extracted from `graph-build.ts` to keep every module under the 300
 * code-line ceiling.
 */
import {
  dispatchStepProblem,
  resourceStepProblem,
  validateFormStepProblem
} from './check-step-targets.ts'
import { streamStepProblem } from './check-streams.ts'
import type { IEdge, IEdgeType } from './graph-types.ts'
import {
  chainOf,
  isBinding,
  parseStoreRead,
  unitKey,
  type IBinding,
  type ICondition,
  type IPage,
  type IPageNode,
  type IProject,
  type IStep
} from './scan.ts'

/** Callback signature matching `addRef` in `graph-build.ts`. */
export type IAddRefFn = (
  project: IProject,
  edges: IEdge[],
  problems: string[],
  where: string,
  from: string,
  kind: string,
  id: string,
  type: IEdgeType,
  label?: string
) => void

/** Callback signature matching `bindEdge` in `graph-build.ts`. */
export type IBindEdgeFn = (
  project: IProject,
  binding: IBinding,
  key: string,
  prop: string,
  where: string,
  inScope: ReadonlySet<string>,
  inTemplate: boolean,
  edges: IEdge[],
  problems: string[]
) => void

/** Shared context passed when recursively walking event-chain steps for graph edges. */
export type IGraphStepCtx = {
  readonly project: IProject
  readonly key: string
  readonly where: string
  readonly inScope: ReadonlySet<string>
  readonly inTemplate: boolean
  readonly errorOwners: ReadonlyMap<string, string>
  readonly resourceTagOwners: ReadonlyMap<string, readonly string[]>
  readonly edges: IEdge[]
  readonly problems: string[]
  readonly addRef: IAddRefFn
  readonly bindEdge: IBindEdgeFn
}

/** Builds an O(1) map from resource cache tag -> resource unit ids declaring that tag. */
export function buildResourceTagOwnerMap(
  project: IProject
): ReadonlyMap<string, readonly string[]> {
  /** Tag string -> ordered unique list of owning resource ids. */
  const owners = new Map<string, string[]>()
  /** Tracks `(tag, resId)` pairs for O(1) dedup. */
  const seen = new Set<string>()
  for (const unit of project.units.values()) {
    if (unit.config.kind !== 'resource' || unit.config.tags === undefined) continue
    for (const tags of Object.values(unit.config.tags)) {
      for (const tag of tags) {
        const pair = `${tag}\0${unit.id}`
        if (seen.has(pair)) continue
        seen.add(pair)
        const list = owners.get(tag)
        if (list !== undefined) list.push(unit.id)
        else owners.set(tag, [unit.id])
      }
    }
  }
  return owners
}

/** Builds an O(1) map from declared application error code -> owning `errors:<id>` graph key. */
export function buildErrorCodeOwnerMap(project: IProject): ReadonlyMap<string, string> {
  /** Error code string -> first owning `errors:<id>` key. */
  const owners = new Map<string, string>()
  for (const unit of project.units.values()) {
    if (unit.config.kind !== 'errors') continue
    /** Canonical graph key of the owning error catalog unit. */
    const unitKeyStr = unitKey('errors', unit.id)
    for (const code of Object.keys(unit.config.codes)) {
      if (!owners.has(code)) owners.set(code, unitKeyStr)
    }
  }
  return owners
}

/** Resolves the graph target key (`errors:<id>#<code>`) for an application error code. */
export function errorCodeTargetKey(errorOwners: ReadonlyMap<string, string>, code: string): string {
  /** Owning `errors:<id>` unit key, if declared. */
  const owner = errorOwners.get(code)
  return owner !== undefined ? `${owner}#${code}` : `errors:unknown#${code}`
}

/** Walks a condition expression, recording edges for any reactive bindings inside it. */
export function walkStepCondition(gctx: IGraphStepCtx, cond: ICondition, label: string): void {
  if (isBinding(cond)) {
    gctx.bindEdge(
      gctx.project,
      cond,
      gctx.key,
      label,
      gctx.where,
      gctx.inScope,
      gctx.inTemplate,
      gctx.edges,
      gctx.problems
    )
    return
  }
  if ('$result' in cond || '$error' in cond || '$event' in cond) return
  if ('$not' in cond) {
    walkStepCondition(gctx, cond.$not, label)
  } else if ('$and' in cond) {
    for (const c of cond.$and) walkStepCondition(gctx, c, label)
  } else if ('$or' in cond) {
    for (const c of cond.$or) walkStepCondition(gctx, c, label)
  } else if ('$eq' in cond || '$ne' in cond) {
    /** Left and right comparison operands. */
    const pair = '$eq' in cond ? cond.$eq : cond.$ne
    for (const side of pair) {
      if (isBinding(side)) {
        gctx.bindEdge(
          gctx.project,
          side,
          gctx.key,
          label,
          gctx.where,
          gctx.inScope,
          gctx.inTemplate,
          gctx.edges,
          gctx.problems
        )
      }
    }
  }
}

/**
 * Recursively walks event steps (including `when`, `else`, `into`, `then`, `catch`) and records
 * edges.
 */
export function walkEventSteps(gctx: IGraphStepCtx, steps: readonly IStep[], event: string): void {
  const { project, key, where, edges, problems, addRef, errorOwners } = gctx
  for (const step of steps) {
    if (step.when !== undefined) walkStepCondition(gctx, step.when, `${event}:when`)
    if ('effect' in step) {
      addRef(project, edges, problems, where, key, 'effect', step.effect, 'handled-by', event)
    } else if ('set' in step) {
      addRef(
        project,
        edges,
        problems,
        where,
        key,
        'store',
        step.set.store,
        'writes',
        `${event} → ${step.set.select}`
      )
    } else if ('patch' in step) {
      addRef(
        project,
        edges,
        problems,
        where,
        key,
        'store',
        step.patch.store,
        'writes',
        `${event} → patch`
      )
    } else if ('dispatch' in step) {
      addRef(
        project,
        edges,
        problems,
        where,
        key,
        'store',
        step.dispatch.store,
        'writes',
        `${event} → dispatch:${step.dispatch.type ?? ''}`
      )
      /** Problem when the store cannot handle the action. */
      const actionProblem = dispatchStepProblem(project, step.dispatch.store, step.dispatch.type)
      if (actionProblem !== undefined) problems.push(`${where}: ${actionProblem}`)
    } else if ('resource' in step) {
      /** Resource unit id before the `.op` separator. */
      const resId = step.resource.split('.')[0]
      addRef(
        project,
        edges,
        problems,
        where,
        key,
        'resource',
        resId,
        'calls',
        `${event} → ${step.resource}`
      )
      /** Problem when the step names no declared operation. */
      const opProblem = resourceStepProblem(project, step.resource)
      if (opProblem !== undefined) problems.push(`${where}: ${opProblem}`)
      /** Problem when the step calls a stream operation. */
      const streamProblem = streamStepProblem(project, step.resource)
      if (streamProblem !== undefined) problems.push(`${where}: ${streamProblem}`)
    } else if ('invalidate' in step) {
      for (const tag of step.invalidate) {
        /** Resources owning this cache tag, if any. */
        const taggedResources = gctx.resourceTagOwners.get(tag)
        if (taggedResources !== undefined && taggedResources.length > 0) {
          for (const resId of taggedResources) {
            addRef(
              project,
              edges,
              problems,
              where,
              key,
              'resource',
              resId,
              'calls',
              `${event} → invalidate:${tag}`
            )
          }
        } else if (project.units.has(unitKey('resource', tag))) {
          addRef(
            project,
            edges,
            problems,
            where,
            key,
            'resource',
            tag,
            'calls',
            `${event} → invalidate:${tag}`
          )
        }
      }
    } else if ('download' in step) {
      if (step.download.resource !== undefined) {
        const resId = step.download.resource.split('.')[0]
        addRef(
          project,
          edges,
          problems,
          where,
          key,
          'resource',
          resId,
          'calls',
          `${event} → download:${step.download.resource}`
        )
      }
      if (step.download.onProgressStore !== undefined) {
        addRef(
          project,
          edges,
          problems,
          where,
          key,
          'store',
          step.download.onProgressStore.store,
          'writes',
          `${event} → ${step.download.onProgressStore.select}`
        )
      }
    } else if ('validateForm' in step) {
      /** Problem when the step lists no fields. */
      const fieldsProblem = validateFormStepProblem(step.validateForm)
      if (fieldsProblem !== undefined) problems.push(`${where}: ${fieldsProblem}`)
    } else if ('all' in step) {
      walkEventSteps(gctx, step.all, event)
    } else if ('transaction' in step) {
      for (const storeId of step.transaction.stores) {
        addRef(
          project,
          edges,
          problems,
          where,
          key,
          'store',
          storeId,
          'writes',
          `${event} → transaction`
        )
      }
      walkEventSteps(gctx, step.transaction.steps, event)
    }
    if (step.into !== undefined) {
      addRef(
        project,
        edges,
        problems,
        where,
        key,
        'store',
        step.into.store,
        'writes',
        `${event} → ${step.into.select}`
      )
    }
    if (step.else !== undefined) walkEventSteps(gctx, step.else, event)
    if (step.then !== undefined) walkEventSteps(gctx, step.then, event)
    if (step.catch !== undefined) {
      for (const clause of step.catch) {
        if (clause.code !== undefined) {
          edges.push({
            from: key,
            to: errorCodeTargetKey(errorOwners, clause.code),
            type: 'handles',
            label: `${event} → ${clause.code}`
          })
        }
        walkEventSteps(gctx, clause.steps, event)
      }
    }
  }
}

/** Walks `node.behavior.open` and `node.behavior.onDismiss` to record graph edges. */
export function walkBehaviorRefs(gctx: IGraphStepCtx, node: IPageNode): void {
  const b = node.behavior
  if (b === undefined) return
  if (b.open !== undefined && isBinding(b.open)) {
    gctx.bindEdge(
      gctx.project,
      b.open,
      gctx.key,
      'behavior.open',
      gctx.where,
      gctx.inScope,
      gctx.inTemplate,
      gctx.edges,
      gctx.problems
    )
  }
  if (b.onDismiss !== undefined) {
    walkEventSteps(gctx, chainOf(b.onDismiss).steps, 'behavior.onDismiss')
  }
}

/** Records graph edges for valid page router extras (`loader`, `action`, `guard`, `leaveGuard`). */
export function recordPageRouterEdges(project: IProject, page: IPage, edges: IEdge[]): void {
  /** Graph key of the page node. */
  const pageKey = `page:${page.id}`
  if (page.loader !== undefined && page.loader.includes('.')) {
    /** Resource id extracted from `<resourceId>.<op>`. */
    const resId = page.loader.slice(0, page.loader.indexOf('.'))
    if (project.units.has(unitKey('resource', resId))) {
      edges.push({
        from: pageKey,
        to: unitKey('resource', resId),
        type: 'reads',
        label: `loader ← ${page.loader}`
      })
    }
  }
  if (page.action !== undefined && project.units.has(unitKey('effect', page.action))) {
    edges.push({
      from: pageKey,
      to: unitKey('effect', page.action),
      type: 'handled-by',
      label: 'action'
    })
  }
  if (page.guard !== undefined && project.units.has(unitKey('effect', page.guard))) {
    edges.push({
      from: pageKey,
      to: unitKey('effect', page.guard),
      type: 'handled-by',
      label: 'guard'
    })
  }
  if (page.leaveGuard !== undefined) {
    if (project.units.has(unitKey('effect', page.leaveGuard))) {
      edges.push({
        from: pageKey,
        to: unitKey('effect', page.leaveGuard),
        type: 'handled-by',
        label: 'leaveGuard'
      })
    } else if (page.leaveGuard.includes('.')) {
      const { store, field } = parseStoreRead(page.leaveGuard)
      if (project.units.has(unitKey('store', store))) {
        edges.push({
          from: pageKey,
          to: unitKey('store', store),
          type: 'reads',
          label: `leaveGuard ← ${field ?? ''}`
        })
      }
    }
  }
}
