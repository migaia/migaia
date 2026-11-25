import { defineDerive } from '@migaia/part-host'

/** Computes console authentication, scope breadcrumb, and active layout/view projections. */
export function computeSessionSummary(stores: {
  readonly session: {
    readonly userId: string
    readonly displayName: string
    readonly activeTenant: string
    readonly activeWorkspace: string
    readonly activeProject: string
    readonly layoutMode: string
    readonly viewMode: string
    readonly errorMessage: string
  }
}): {
  readonly authenticated: boolean
  readonly scopeLabel: string
  readonly isGridLayout: boolean
  readonly isPreviewMode: boolean
  readonly hasError: boolean
} {
  /** Signed-in status. */
  const authenticated = stores.session.userId.length > 0
  /** Human-readable active scope breadcrumb. */
  const parts = [
    stores.session.activeTenant,
    stores.session.activeWorkspace,
    stores.session.activeProject
  ].filter((seg) => seg.length > 0)
  return {
    authenticated,
    scopeLabel: parts.length > 0 ? parts.join(' / ') : 'Personal',
    isGridLayout: stores.session.layoutMode === 'grid',
    isPreviewMode: stores.session.viewMode === 'preview',
    hasError: stores.session.errorMessage.length > 0
  }
}

export default defineDerive({
  reads: ['session'],
  compute: 'computeSessionSummary'
})
