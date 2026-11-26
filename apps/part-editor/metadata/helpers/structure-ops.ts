/** Thin re-export delegating structure ops to `@migaia/part-plugin-studio`. */
import { defineHelper } from '@migaia/part-host'
export {
  applyBatchNodes,
  applyCopyNode,
  applyMoveNode,
  applyNodeExtrasPatch,
  applyWrapFragment,
  getSiblingBounds,
  safeParseJson
} from '@migaia/part-plugin-studio'
export default defineHelper({})
