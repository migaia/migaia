/**
 * Relationship graph entrypoint (`@migaia/part-host` equivalent in the POC). Re-exports graph types
 * (`graph-types.ts`), static graph builder (`graph-build.ts`), and linear-time Agent/developer
 * queries (`graph-query.ts`).
 */
export { buildGraph } from './graph-build.ts'
export {
  queryContext,
  queryEvent,
  queryImpact,
  queryNode,
  queryOverview,
  queryPart,
  queryResource,
  queryStore,
  queryTrace
} from './graph-query.ts'
export {
  nodeKey,
  STANDARD_DOM_EVENTS,
  type IEdge,
  type IEdgeType,
  type IGraph,
  type IGraphNode,
  type IResourceOpKind
} from './graph-types.ts'
