/** App-scoped UI interaction store replacing all legacy component `useState` hooks. */
import { defineStore } from '@migaia/part-host'

/** Initial UI state for shell menus, dialogs, list filters, and 3D graph inspector. */
export const initialUi = {
  menuOpen: false,
  tenantMenuOpen: false,
  paletteOpen: false,
  paletteQuery: '',
  dismissedToast: '',
  createWsOpen: false,
  createProjOpen: false,
  copyProjOpen: false,
  rollbackConfirmOpen: false,
  saveVersionOpen: false,
  restoreVersionId: '',
  uploadAssetOpen: false,
  createLibOpen: false,
  inviteMemberOpen: false,
  createPresetOpen: false,
  dangerConfirmOpen: false,
  advancedSlugOpen: false,
  slugTouched: false,
  dialogNameError: '',
  dialogSlugError: '',
  searchQuery: '',
  statusFilter: 'all',
  roleFilter: 'all',
  scopeFilter: 'all',
  dataTab: 'resources',
  selectedBuildId: '',
  versionNameDraft: '',
  assetNameDraft: '',
  copiedAssetHash: '',
  selectedNodeId: '',
  hoveredNodeId: '',
  mapSearch: '',
  mapKindFilter: 'all',
  localGraphDepth: 0
}

export default defineStore({ initial: 'initialUi', scope: 'app' })
