/** Thin re-export delegating preset catalog & renderer to `@migaia/part-plugin-studio`. */
import { defineHelper } from '@migaia/part-host'
export {
  DEFAULT_ECOMMERCE_PRESET,
  PRESET_BLOCK_KEYS,
  PRESET_BLOCK_META,
  renderPresetFilesClient
} from '@migaia/part-plugin-studio'
export default defineHelper({})
