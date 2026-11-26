/** Thin re-export delegating canvas geometry & `HighlightTracker` to `@migaia/part-plugin-studio`. */
import { defineHelper } from '@migaia/part-host'
export {
  findNodeElement,
  HighlightTracker,
  hitTestNode,
  measureHostRect,
  measureNodeRect,
  nearestContainer,
  snapWithGuides
} from '@migaia/part-plugin-studio'
export default defineHelper({})
