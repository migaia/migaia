/** Key rules and list rows of the advanced section dataset editor (`data-*` entries of a node). */
import { defineHelper } from '@migaia/part-host'

/** Key of a `data-*` entry: lowercase letters, digits and dashes, starting with a letter. */
const DATASET_KEY = /^[a-z][a-z0-9-]*$/

/**
 * Keys of `data-*` attributes something else writes on the element: the preview marks every node
 * with `data-node`, `data-part`, `data-address` and `data-preview-state` (the canvas finds and
 * selects nodes through them), and shadcn components style themselves through `data-slot`. A node
 * entry with one of these keys would replace that attribute.
 */
const RESERVED_DATASET_KEYS: ReadonlySet<string> = new Set([
  'node',
  'part',
  'address',
  'preview-state',
  'slot'
])

/** True when `key` may name a node `data-*` entry. */
export function isDatasetKeyAllowed(key: string): boolean {
  return DATASET_KEY.test(key) && !RESERVED_DATASET_KEYS.has(key)
}

/** One listed `data-*` entry: its key and the attribute text shown for it. */
export type IDatasetRow = { readonly name: string; readonly text: string }

/** Rows of the dataset editor list, one per entry of a node's `data` layer, in entry order. */
export function datasetRows(entries: Readonly<Record<string, unknown>>): IDatasetRow[] {
  return Object.entries(entries).map(([name, value]) => ({
    name,
    text: `data-${name}="${String(value)}"`
  }))
}

export default defineHelper({})
