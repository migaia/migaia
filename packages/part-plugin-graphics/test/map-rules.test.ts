/**
 * The 3D relation map follows its rules units: another set of layer, camera, label or colour rules
 * changes where nodes sit, how near the view comes and which colours it uses, without new code.
 */
import { readdirSync } from 'node:fs'
import { defaultRulesOf } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import { colorTupleForNode } from '../src/engines/graph-map-3d/controller.ts'
import { fitGraph3dFrame, graph3dLabelLeft } from '../src/engines/graph-map-3d/frame.ts'
import { compute3dShellLayout } from '../src/engines/graph-map-3d/layout.ts'
import { GRAPH3D_RULES } from '../src/engines/graph-map-3d/rules.ts'
import type { IMaterialTokenPalette } from '../src/material-runtime.ts'
import part from '../src/parts/graph-map-3d/index.tsx'

/** A project with one page. */
const GRAPH = {
  nodes: [
    { id: 'project:a', kind: 'project', label: 'A' },
    { id: 'page:b', kind: 'page', label: 'B' }
  ],
  edges: [{ from: 'project:a', to: 'page:b', kind: 'contains' }]
}

/** Dark palette with a known accent. */
const DARK = {
  bg: [0, 0, 0, 1],
  accent: [1, 1, 1, 1],
  indigo: [0, 0, 1, 1]
} as unknown as IMaterialTokenPalette

describe('3D relation map rules', () => {
  it('place kinds on the layer and at the size the layer rules give', () => {
    const { layers } = GRAPH3D_RULES
    /** The page moves to the outermost layer, which is larger, and nodes do not grow. */
    const other = {
      ...layers,
      kinds: [['project'], [], [], ['page']],
      radii: [0, 40, 52, 200],
      node: { ...layers.node, sizes: [{ from: 0, radius: 5 }], growth: 0 }
    }
    const page = compute3dShellLayout(GRAPH).nodes[1]
    const moved = compute3dShellLayout(GRAPH, other).nodes[1]
    expect([page.shell, Math.hypot(page.x, page.z)]).toEqual([1, 40])
    expect([moved.shell, Math.round(Math.hypot(moved.x, moved.z)), moved.radius]).toEqual([
      3, 200, 5
    ])
    expect(compute3dShellLayout(GRAPH).nodes[1]).toEqual(page)
  })

  it('keep the view and the labels within the camera and label rules', () => {
    const layout = compute3dShellLayout(GRAPH)
    const camera = { ...GRAPH3D_RULES.camera, nodeDistance: 400, distance: 90 }
    const ids = new Set(['project:a'])
    expect(fitGraph3dFrame(layout, ids, 'project:a', 45, 1, 0, 0, camera).dist).toBe(400)
    expect(fitGraph3dFrame(layout, new Set(), undefined, 45, 1, 0, 0, camera).dist).toBe(90)
    expect(graph3dLabelLeft(40, 100, 280, { ...GRAPH3D_RULES.labels, gap: 20 })).toBe(60)
  })

  it('colour a kind from the colour rules', () => {
    const page = compute3dShellLayout(GRAPH).nodes[1]
    const colors = {
      ...GRAPH3D_RULES.colors,
      dark: { ...GRAPH3D_RULES.colors.dark, page: '#ff0000' }
    }
    expect(colorTupleForNode(page, DARK, false, false, colors)).toEqual([1, 0, 0, 1])
  })

  it('names every rules unit the map follows, each with a prop that replaces it', () => {
    /** Rules unit by the prop that replaces it. */
    const followed = Object.entries(part.props).flatMap(([prop, spec]) => {
      const rules = defaultRulesOf(spec)
      return rules === undefined ? [] : [[prop, rules]]
    })
    const files = readdirSync(new URL('../src/rules/', import.meta.url))
    const units = files.map((file) => `graphics:${file.replace('.ts', '')}`)
    expect(followed).toEqual(
      Object.keys(GRAPH3D_RULES).map((name) => [name, `graphics:map-${name}`])
    )
    expect(new Set(followed.map(([, rules]) => rules))).toEqual(new Set(units))
  })
})
