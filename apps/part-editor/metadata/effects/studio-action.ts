import { defineEffect } from '@migaia/part-host'

/**
 * Handles Studio editor interactions: layout switching (`split` <-> `free`), chart library
 * switching (`echarts` | `lightweight` | `vega` | `recharts`), inspector visibility toggling,
 * property update validation, and draft persistence.
 */
export async function runStudioAction(ctx: {
  readonly detail?: unknown
  readonly stores: {
    readonly editor: {
      get(): Record<string, unknown>
      setField(key: string, value: unknown): void
    }
  }
  readonly resources: {
    readonly 'studio-api': {
      mutate(args: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
}): Promise<void> {
  /** Action discriminator from event args or validated `FormRuntime.submit(values)` callback. */
  const detailObj = (ctx.detail ?? {}) as {
    readonly action?: string
    readonly value?: unknown
    readonly nodeId?: string
    readonly propNodeId?: unknown
  }
  /** Normalized action name (infers `'save-prop'` for validated `inspector-form` submits). */
  const action =
    detailObj.action !== undefined
      ? String(detailObj.action)
      : 'propNodeId' in detailObj
        ? 'save-prop'
        : ''
  /** Current editor store snapshot. */
  const state = ctx.stores.editor.get()

  if (action === 'toggle-layout') {
    /** Next layout mode toggling between `split` and `free`. */
    const nextLayout = state.layoutMode === 'split' ? 'free' : 'split'
    ctx.stores.editor.setField('layoutMode', nextLayout)
    ctx.stores.editor.setField('statusMessage', `layout:${nextLayout}`)
    return
  }
  if (action === 'toggle-split-direction') {
    /** Next split orientation. */
    const nextDir = state.splitDirection === 'horizontal' ? 'vertical' : 'horizontal'
    ctx.stores.editor.setField('splitDirection', nextDir)
    ctx.stores.editor.setField('statusMessage', `split:${nextDir}`)
    return
  }
  if (action === 'switch-chart') {
    /** Requested chart engine key (`echarts` | `lightweight` | `vega` | `recharts`). */
    const nextEngine = String(detailObj.value ?? 'echarts')
    ctx.stores.editor.setField('chartEngine', nextEngine)
    ctx.stores.editor.setField('statusMessage', `chart:${nextEngine}`)
    return
  }
  if (action === 'toggle-inspector') {
    ctx.stores.editor.setField('showInspector', !state.showInspector)
    return
  }
  if (action === 'select-node') {
    /** Target node identifier selected in outline or canvas. */
    const nodeId = String(detailObj.nodeId ?? detailObj.value ?? '')
    ctx.stores.editor.setField('selectedNodeId', nodeId)
    ctx.stores.editor.setField('propNodeId', nodeId)
    return
  }
  if (action === 'save-prop') {
    /** Validated node identifier. */
    const nodeId = String(state.propNodeId ?? '').trim()
    /** Validated numeric height string. */
    const heightNum = Number(state.propHeight)
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(nodeId)) {
      ctx.stores.editor.setField('propError', 'Invalid node id')
      ctx.stores.editor.setField('statusMessage', 'validation-failed')
      return
    }
    if (!Number.isFinite(heightNum) || heightNum < 80 || heightNum > 2000) {
      ctx.stores.editor.setField('propError', 'Height must be between 80 and 2000')
      ctx.stores.editor.setField('statusMessage', 'validation-failed')
      return
    }
    ctx.stores.editor.setField('propError', '')
    await ctx.resources['studio-api'].mutate({
      path: '/api/cmd/draft.save',
      payload: { nodeId, title: String(state.propTitle ?? ''), height: heightNum }
    })
    ctx.stores.editor.setField('statusMessage', 'prop-saved')
    return
  }
  if (action === 'save-draft') {
    await ctx.resources['studio-api'].mutate({
      path: '/api/cmd/draft.save',
      payload: {
        tenant: state.activeTenant,
        workspace: state.activeWorkspace,
        project: state.activeProject,
        layoutMode: state.layoutMode,
        chartEngine: state.chartEngine
      }
    })
    ctx.stores.editor.setField('statusMessage', 'draft-saved')
  }
}

export default defineEffect({
  run: 'runStudioAction',
  reads: ['editor'],
  writes: ['editor'],
  resources: ['studio-api']
})
