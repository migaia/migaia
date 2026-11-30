/** Thin re-export delegating structure request builders to `@migaia/part-plugin-studio`. */
import { defineHelper } from '@migaia/part-host'
export {
  applyStructureLocalFallback as applyLocalFallback,
  buildStructureEditRequest as buildEditRequest
} from '@migaia/part-plugin-studio'
export default defineHelper({})
