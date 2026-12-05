/**
 * Field edits of the selected layout region: its id, its cell (placed through the grid engine, so
 * the other regions move out of the way) and the minimum sizes of a scale region. An unchanged or
 * non-numeric value yields no action.
 */
import { defineHelper } from '@migaia/part-host'
import { changedCells, engineOf, type ILayoutDesignerRegion } from '@migaia/part-plugin-studio'
import type { IDesignerCommitInput } from './designer-commit.ts'
import { DesignerField } from './designer-fields.ts'

/** Whole number typed into a field, or `undefined` for empty or non-numeric text. */
export function wholeOf(text: string): number | undefined {
  /** Rounded value. */
  const value = Math.round(Number(text))
  return text.trim() === '' || !Number.isFinite(value) ? undefined : value
}

/** Cells the engine changes when the selected region takes the typed cell field. */
function cellAction(
  region: ILayoutDesignerRegion,
  input: IDesignerCommitInput,
  key: string,
  n: number
) {
  /** Typed cell. */
  const cell = {
    colStart: key === DesignerField.x ? n + 1 : region.cell.colStart,
    rowStart: key === DesignerField.y ? n + 1 : region.cell.rowStart,
    colSpan: key === DesignerField.w ? n : region.cell.colSpan,
    rowSpan: key === DesignerField.h ? n : region.cell.rowSpan
  }
  /** Engine over the regions as shown. */
  const engine = engineOf(input.columns, input.regions)
  engine.resize(region.id, cell.colSpan, cell.rowSpan)
  engine.move(region.id, cell.colStart, cell.rowStart)
  /** Cells the placement changed. */
  const cells = changedCells(input.regions, engine)
  return Object.keys(cells).length === 0 ? undefined : ({ type: 'cells', cells } as const)
}

/** Action of a field of the selected region; `undefined` when nothing changes. */
export function regionAction(
  region: ILayoutDesignerRegion,
  input: IDesignerCommitInput,
  key: string,
  text: string
) {
  if (key === DesignerField.regionId) {
    /** Typed id. */
    const next = text.trim()
    return next === region.id ? undefined : ({ type: 'rename', id: region.id, next } as const)
  }
  /** Typed whole number. */
  const n = wholeOf(text)
  if (key === DesignerField.minWidth || key === DesignerField.minHeight) {
    /** Size in px, or null to remove it. */
    const px = n === undefined ? null : Math.max(0, n)
    /** True for the width, false for the height. */
    const wide = key === DesignerField.minWidth
    if (String(px ?? '') === (wide ? region.minWidth : region.minHeight)) return undefined
    return wide
      ? ({ type: 'scale', id: region.id, minWidth: px } as const)
      : ({ type: 'scale', id: region.id, minHeight: px } as const)
  }
  return n === undefined ? undefined : cellAction(region, input, key, n)
}

export default defineHelper({})
