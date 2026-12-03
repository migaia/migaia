/**
 * Dataset editor keys: a `data-*` entry the user adds must not replace an attribute the runtime
 * itself writes (the preview marks each node with `data-node`, `data-part`, `data-address` and
 * `data-preview-state`; shadcn components style themselves through `data-slot`).
 */
import { describe, expect, it } from 'vitest'
import { isDatasetKeyAllowed } from '../src/parts/dataset-editor/index.tsx'

describe('dataset editor keys', () => {
  it('accepts kebab-case keys starting with a letter', () => {
    expect(isDatasetKeyAllowed('panel')).toBe(true)
    expect(isDatasetKeyAllowed('order-id')).toBe(true)
    expect(isDatasetKeyAllowed('1st')).toBe(false)
    expect(isDatasetKeyAllowed('Panel')).toBe(false)
  })

  it('refuses keys of attributes the runtime and the parts write', () => {
    for (const key of ['node', 'part', 'address', 'preview-state', 'slot'])
      expect(isDatasetKeyAllowed(key)).toBe(false)
  })
})
