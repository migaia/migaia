/** Thin re-export delegating graph projection helpers to `@migaia/part-plugin-studio`. */
import { defineHelper } from '@migaia/part-host'
export {
  buildContractRows,
  collectTraceAndImpact,
  emptyGraphView,
  localizeGraphKind,
  STUDIO_GRAPH_DEPTH_OPTIONS as DEPTH_OPTIONS,
  type IContractRow,
  type IInspectorRelation,
  type IKindChip,
  type IMapEdge,
  type IMapNode
} from '@migaia/part-plugin-studio'
export default defineHelper({})
