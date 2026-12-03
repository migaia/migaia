/**
 * The editor opens in interact mode: no select overlay covers the preview, so a click on a preview
 * element runs its behaviour. Nodes are selected in the outline, or on the canvas after turning
 * select mode on.
 */
import { describe, expect, it } from 'vitest'
import { initial } from '../metadata/stores/ui.ts'

describe('editor UI defaults', () => {
  it('starts with select mode off', () => {
    expect(initial.selectMode).toBe(false)
  })
})
