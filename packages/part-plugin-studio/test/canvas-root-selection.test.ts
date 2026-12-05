/**
 * The canvas draws no selection mark on the page root: the overlay controller drops the measured
 * selection box of the root before publishing the snapshot, and keeps the hover box and every other
 * selection.
 */
import { expect, it } from 'vitest'
import { withoutRootSelection } from '../src/studio-helpers/canvas-overlay.ts'

/** Measured box of one node. */
const BOX = { left: 0, top: 0, width: 10, height: 10 }

it('drops the selection box of the page root only', () => {
  /** Snapshot with the root selected and a child hovered. */
  const snapshot = {
    selected: { id: 'root', part: 'x:box', box: BOX },
    hovered: { id: 'a', part: 'x:box', box: BOX }
  }
  expect(withoutRootSelection(snapshot, 'root')).toEqual({ hovered: snapshot.hovered })
  expect(withoutRootSelection(snapshot, 'other')).toBe(snapshot)
  expect(withoutRootSelection(snapshot, undefined)).toBe(snapshot)
})
