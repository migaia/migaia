/**
 * Region inspector and board labels of the layout designer: the kind choices (the kinds that do not
 * generate code yet are listed but disabled), the primary-region toggle, the scale axis toggles,
 * the tile title and caption of each region, and the removal confirmation title.
 */
import { defineHelper } from '@migaia/part-host'
import { LayoutRegionKind, type ILayoutDesignerRegion } from '@migaia/part-plugin-studio'
import type { IDesignerRemoval } from '../stores/designer.ts'
import type { ICatalog, ITextKey } from './canvas-tool-specs.ts'

/** Separator between a name and the mark after it. */
const MARK = ' · '

/** Label key of each region kind, and whether it generates code today. */
const KIND_SPECS: Readonly<Record<LayoutRegionKind, readonly [ITextKey, boolean]>> = {
  card: ['kindCard', true],
  native: ['kindNative', true],
  scale: ['kindScale', true],
  draggable: ['kindDraggable', false],
  dragScale: ['kindDragScale', false]
}

/** Kind choices of the region kind select. */
export function kindOptions(catalog: ICatalog) {
  /** One choice per kind. */
  const options: { value: LayoutRegionKind; label: string; disabled: boolean }[] = []
  // Bounded: the five `LayoutRegionKind` keys.
  for (const kind of Object.keys(LayoutRegionKind) as LayoutRegionKind[]) {
    const [label, supported] = KIND_SPECS[kind]
    options.push({
      value: kind,
      label: supported ? catalog[label] : `${catalog[label]}${MARK}${catalog.kindUnsupported}`,
      disabled: !supported
    })
  }
  return options
}

/** Toggle buttons choosing the axis a scale region resizes along. */
export function axisRows(catalog: ICatalog, region: ILayoutDesignerRegion | undefined) {
  return (['x', 'y'] as const).map((axis) => ({
    key: axis,
    axis,
    testId: `scale-axis-${axis}`,
    label: axis === 'x' ? catalog.scaleAxisX : catalog.scaleAxisY,
    pressed: region?.axis === axis,
    variant: region?.axis === axis ? 'secondary' : 'outline'
  }))
}

/** Primary-region toggle of the selected region. */
export function primaryToggle(catalog: ICatalog, region: ILayoutDesignerRegion | undefined) {
  /** True when the region holds the page content. */
  const primary = region?.primary === true
  return {
    primaryLabel: primary ? catalog.regionIsPrimary : catalog.regionPrimary,
    primaryVariant: primary ? 'secondary' : 'outline',
    primaryPressed: primary
  }
}

/** Regions with their board tile title (label, else position) and caption (id, primary mark). */
export function regionTiles(catalog: ICatalog, regions: readonly ILayoutDesignerRegion[]) {
  return regions.map((region, index) => ({
    ...region,
    title: region.label || catalog.regionPlaceholder.replace('{n}', String(index + 1)),
    caption: region.primary ? `${region.id}${MARK}${catalog.regionIsPrimary}` : region.id
  }))
}

/** Title of the removal confirmation. */
export function removalTitle(catalog: ICatalog, removal: IDesignerRemoval | null): string {
  return removal?.kind === 'count' ? catalog.regionCountTitle : catalog.regionDeleteTitle
}

export default defineHelper({})
