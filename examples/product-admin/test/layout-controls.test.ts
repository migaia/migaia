/**
 * A collapsed layout region is hidden together with everything inside it. So every region the admin
 * shell lets a user collapse also has a `layout:control` for it outside that region, or a collapse
 * could never be undone.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Page node shape this test reads. */
type IPageNode = {
  readonly id: string
  readonly part: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
  readonly slots?: Readonly<Record<string, IPageNode>>
}

/** One collapse control and the regions it sits inside. */
type ICollapseControl = { readonly regionId: string; readonly insideRegions: readonly string[] }

/** Admin shell page root. */
const root = (
  JSON.parse(readFileSync(resolve(import.meta.dirname, '../pages/admin-layout.json'), 'utf8')) as {
    readonly root: IPageNode
  }
).root

/** Collects every collapse control under `node`; `regions` lists the regions around `node`. */
function collectCollapseControls(
  node: IPageNode,
  regions: readonly string[],
  out: ICollapseControl[]
): void {
  /** Regions around the children of `node`. */
  const inner =
    node.part === 'layout:region' ? [...regions, String(node.props?.regionId ?? 'main')] : regions
  if (node.part === 'layout:control' && node.props?.action === 'collapse')
    out.push({ regionId: String(node.props.regionId ?? 'sidebar'), insideRegions: regions })
  for (const child of node.children ?? []) collectCollapseControls(child, inner, out)
  for (const slot of Object.values(node.slots ?? {})) collectCollapseControls(slot, inner, out)
}

describe('admin layout controls', () => {
  it('can expand every region it can collapse', () => {
    /** Collapse controls of the page. */
    const controls: ICollapseControl[] = []
    collectCollapseControls(root, [], controls)
    expect(controls.length).toBeGreaterThan(0)
    /** Regions some control collapses. */
    const collapsible = new Set(controls.map((control) => control.regionId))
    /** Regions with a control outside them. */
    const reachable = new Set(
      controls
        .filter((control) => !control.insideRegions.includes(control.regionId))
        .map((control) => control.regionId)
    )
    expect([...collapsible].filter((region) => !reachable.has(region))).toEqual([])
  })
})
