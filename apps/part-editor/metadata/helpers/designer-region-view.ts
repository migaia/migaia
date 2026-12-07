/**
 * Region inspector view of the layout designer: the selected region's id, cell and scale-size field
 * rows (each with the step its typed text commits), its kind choices, the primary-region and scale
 * axis toggles, and the plan of its delete button (ask first when it holds page content).
 */
import { defineHelper } from '@migaia/part-host'
import { LayoutRegionKind, type ILayoutDesignerRegion } from '@migaia/part-plugin-studio'
import type { ICatalog } from './canvas-tool-specs.ts'
import { planDesignerCommit, type IDesignerCommitInput } from './designer-commit.ts'
import { cellTexts, fieldRows } from './designer-fields.ts'
import { axisRows, kindOptions, primaryToggle } from './designer-inspector.ts'
import { commitStep, withCommits } from './designer-steps.ts'

/** Inspector state of the selected region, each field row with the step its typed text commits. */
export function inspectorView(
  catalog: ICatalog,
  typed: Readonly<Record<string, string>>,
  region: ILayoutDesignerRegion | undefined,
  input: IDesignerCommitInput
) {
  /** Delete button plan: ask first when the region holds page content. */
  const remove = commitStep(planDesignerCommit(input, 'delete', ''))
  return {
    deleteKind: remove.commitKind,
    deleteAction: remove.commitAction,
    deleteRemoval: remove.commitRemoval,
    hasRegion: region !== undefined,
    regionId: region?.id ?? '',
    idRows:
      region === undefined
        ? []
        : withCommits(fieldRows({ regionId: region.id }, catalog, typed), input, typed),
    cellRows:
      region === undefined
        ? []
        : withCommits(fieldRows(cellTexts(region), catalog, typed), input, typed),
    kindValue: region?.kind ?? '',
    kindOptions: kindOptions(catalog),
    ...primaryToggle(catalog, region),
    isScale: region?.kind === LayoutRegionKind.scale || region?.kind === LayoutRegionKind.dragScale,
    axisRows: axisRows(catalog, region),
    scaleRows:
      region === undefined
        ? []
        : withCommits(
            fieldRows({ minWidth: region.minWidth, minHeight: region.minHeight }, catalog, typed),
            input,
            typed
          )
  }
}

export default defineHelper({})
