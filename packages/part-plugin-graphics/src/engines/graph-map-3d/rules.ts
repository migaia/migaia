/**
 * Rules the 3D relation map follows when a node binds no others: the plain values of the `map-*`
 * rules units. The engine holds no size, colour, speed or gesture of its own.
 */
import { ruleValues } from '@migaia/part-host'
import type { IRgbaTuple } from '../../material-runtime.ts'
import mapCamera from '../../rules/map-camera.ts'
import mapColors from '../../rules/map-colors.ts'
import mapGestures from '../../rules/map-gestures.ts'
import mapLabels from '../../rules/map-labels.ts'
import mapLayers from '../../rules/map-layers.ts'
import mapPanels from '../../rules/map-panels.ts'
import mapScene from '../../rules/map-scene.ts'

/** Values of every `map-*` rules unit, keyed by the part prop that replaces them. */
export const GRAPH3D_RULES = {
  layers: ruleValues(mapLayers),
  colors: ruleValues(mapColors),
  camera: ruleValues(mapCamera),
  gestures: ruleValues(mapGestures),
  labels: ruleValues(mapLabels),
  scene: ruleValues(mapScene),
  panels: ruleValues(mapPanels)
}

/** Rules of one 3D relation map. */
export type IGraph3dRules = typeof GRAPH3D_RULES

/** Colour tables already parsed, by the rule values they come from. */
const PARSED_COLORS = new WeakMap<object, ReadonlyMap<string, IRgbaTuple>>()

/** Channel of `#rrggbb` starting at `from`, in `[0, 1]`. */
function channel(hex: string, from: number): number {
  return Number.parseInt(hex.slice(from, from + 2), 16) / 255
}

/** Colour tuples of a kind to `#rrggbb` table, parsed once per table. */
export function colorTable(
  colors: Readonly<Record<string, string>>
): ReadonlyMap<string, IRgbaTuple> {
  const known = PARSED_COLORS.get(colors)
  if (known !== undefined) return known
  /** Tuple by node kind. */
  const table = new Map<string, IRgbaTuple>()
  for (const [kind, hex] of Object.entries(colors))
    table.set(kind, [channel(hex, 1), channel(hex, 3), channel(hex, 5), 1])
  PARSED_COLORS.set(colors, table)
  return table
}

/** Layer number by node kind, by the rule values it comes from. */
const LAYER_BY_KIND = new WeakMap<object, ReadonlyMap<string, number>>()

/** Layer of every listed node kind, indexed once per rules object. */
export function layerByKind(layers: IGraph3dRules['layers']): ReadonlyMap<string, number> {
  const known = LAYER_BY_KIND.get(layers)
  if (known !== undefined) return known
  /** Layer by kind. */
  const index = new Map<string, number>()
  for (const [layer, kinds] of layers.kinds.entries())
    for (const kind of kinds) index.set(kind, layer)
  LAYER_BY_KIND.set(layers, index)
  return index
}
