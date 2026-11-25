import { defineDerive } from '@migaia/part-host'

/** Computes derived Studio workbench flags and scope label from the `editor` store. */
export function computeStudioSummary(stores: {
  readonly editor: {
    readonly activeTenant: string
    readonly activeWorkspace: string
    readonly activeProject: string
    readonly selectedNodeId: string
    readonly layoutMode: string
    readonly chartEngine: string
    readonly showInspector: boolean
  }
}): {
  readonly hasSelection: boolean
  readonly scopeLabel: string
  readonly isFreeCanvas: boolean
  readonly inspectorOpen: boolean
  readonly activeChartLabel: string
} {
  /** Active editor store state. */
  const e = stores.editor
  /** Non-empty scope segments joined into a readable breadcrumb. */
  const segments = [e.activeTenant, e.activeWorkspace, e.activeProject].filter((s) => s.length > 0)
  return {
    hasSelection: e.selectedNodeId.length > 0,
    scopeLabel: segments.length > 0 ? `${segments.join(' / ')} / studio` : 'local / studio',
    isFreeCanvas: e.layoutMode === 'free',
    inspectorOpen: e.showInspector && e.selectedNodeId.length > 0,
    activeChartLabel: `chart:${e.chartEngine}`
  }
}

export default defineDerive({
  reads: ['editor'],
  compute: 'computeStudioSummary'
})
