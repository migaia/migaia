/** App-scoped UI interaction effect (`ui-action`) replacing all legacy component handlers. */
import { buildDefineTemplate, defineEffect, extractDefineMetadata } from '@migaia/part-host'
import {
  deriveSlugFromTitle,
  navigateTo,
  readLastTenant,
  saveLastTenant,
  SLUG_PATTERN
} from '../helpers/nav.ts'
import {
  saveLocalePreference,
  saveThemePreference,
  type ConsoleLocale,
  type ConsoleThemeMode
} from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type IStoreRef = {
  get(): Record<string, unknown>
  setField?(field: string, value: unknown): void
  set?(patch: Record<string, unknown>): void
}

type ICatalogResourceRef = {
  mutate(args: {
    readonly path: string
    readonly payload: Readonly<Record<string, unknown>>
  }): Promise<unknown>
  governance(args: { readonly tenant: string }): Promise<unknown>
  projectMap(args: {
    readonly tenant: string
    readonly workspace: string
    readonly project: string
  }): Promise<unknown>
}

type IUiActionCtx = {
  readonly detail?: IUiActionInput
  readonly stores: {
    readonly session: IStoreRef
    readonly ui: IStoreRef
    readonly forms: IStoreRef
    readonly catalog: IStoreRef
  }
  readonly resources: {
    readonly catalog: ICatalogResourceRef
  }
  readonly raise?: unknown
  readonly signal?: AbortSignal
}

type IUiActionInput = {
  readonly action?: string
  readonly value?: string
  readonly name?: string
  readonly role?: string
  readonly dialog?: string
  readonly path?: string
  readonly depth?: number
}

function setF(store: IStoreRef, key: string, value: unknown): void {
  if (typeof store.setField === 'function') store.setField(key, value)
  else store.set?.({ [key]: value })
}

function focusByFieldId(fieldId: string): void {
  if (typeof globalThis.document !== 'object') return
  const el = globalThis.document.querySelector<HTMLElement>(`[data-field-id="${fieldId}"]`)
  el?.focus()
}

/** Increments a semver string by `patch`, `minor`, or `major`. */
function bumpSemver(version: string, bump: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim())
  const maj = m ? Number(m[1]) : 0
  const min = m ? Number(m[2]) : 1
  const pat = m ? Number(m[3]) : 0
  if (bump === 'major') return `${maj + 1}.0.0`
  if (bump === 'minor') return `${maj}.${min + 1}.0`
  return `${maj}.${min}.${pat + 1}`
}

type IGovAssetItem = {
  readonly scope: string
  readonly id: string
  readonly kind: string
  readonly name: string
  readonly version: string
  readonly digest: string
  readonly source?: string
  readonly spec?: string
  readonly channel?: string
}

/** Handles all governance-studio create/edit/save/preview/ship/delete actions via `ctx.resources.catalog`. */
async function handleGovernanceAction(
  ctx: IUiActionCtx,
  action: string,
  input: IUiActionInput,
  locale: 'en' | 'zh',
  tenant: string
): Promise<boolean> {
  const { session, ui, catalog } = ctx.stores
  const s = session.get()
  const u = ui.get()
  const catalogRes = ctx.resources.catalog

  if (action === 'gov-open-create') {
    const activeKind =
      String(u.assetKindFilter ?? 'all') !== 'all'
        ? String(u.assetKindFilter)
        : String(u.assetDomain ?? 'theme-preset') === 'theme-preset'
          ? 'theme'
          : String(u.assetDomain) === 'state-logic'
            ? 'model'
            : String(u.assetDomain) === 'ui-layout'
              ? 'part'
              : 'errors'
    setF(ui, 'govEditMode', 'create')
    setF(ui, 'govDraftId', '')
    setF(ui, 'govDraftName', '')
    setF(ui, 'govDraftKind', activeKind)
    setF(ui, 'govDraftVersion', '0.1.0')
    setF(ui, 'govDraftSpec', buildDefineTemplate(activeKind, `my-${activeKind}`))
    setF(ui, 'dialogNameError', '')
    setF(ui, 'dialogSlugError', '')
    setF(ui, 'govEditorOpen', true)
    return true
  }
  if (action === 'gov-open-edit' && input.value) {
    const list = (
      Array.isArray(catalog.get().governance) ? catalog.get().governance : []
    ) as readonly IGovAssetItem[]
    const found = list.find((item) => `${item.kind}:${item.id}` === input.value)
    const [rawKind, rawId] = input.value.split(':')
    setF(ui, 'govEditMode', 'edit')
    setF(ui, 'govDraftId', found?.id ?? rawId ?? '')
    setF(ui, 'govDraftName', found?.name ?? input.name ?? rawId ?? '')
    setF(ui, 'govDraftKind', found?.kind ?? rawKind ?? 'theme')
    setF(ui, 'govDraftVersion', found?.version ?? input.role ?? '1.0.0')
    setF(
      ui,
      'govDraftSpec',
      found?.source ?? found?.spec ?? buildDefineTemplate(rawKind ?? 'theme', rawId ?? 'custom')
    )
    setF(ui, 'dialogNameError', '')
    setF(ui, 'dialogSlugError', '')
    setF(ui, 'govEditorOpen', true)
    return true
  }
  if (action === 'gov-save-asset') {
    const name = String(u.govDraftName ?? '').trim()
    const rawId = String(u.govDraftId ?? '').trim() || deriveSlugFromTitle(name, 'asset')
    const version = String(u.govDraftVersion ?? '0.1.0').trim() || '0.1.0'
    const source = String(u.govDraftSpec ?? '').trim()
    const scope = String(u.assetScope ?? 'org')
    if (name === '') {
      setF(ui, 'dialogNameError', tConsole(locale, 'workspace.nameRequired'))
      return true
    }
    const extracted = extractDefineMetadata(source)
    if (!extracted.valid) {
      setF(ui, 'dialogSlugError', extracted.error)
      return true
    }
    const activeTenant = tenant || readLastTenant()
    if (activeTenant === '') return true
    const res = (await catalogRes.mutate({
      path: `/api/t/${encodeURIComponent(activeTenant)}/cmd/governance.upsert`,
      payload: {
        id: rawId,
        scope,
        ...(s.activeWorkspace ? { workspace: String(s.activeWorkspace) } : {}),
        ...(s.activeProject ? { project: String(s.activeProject) } : {}),
        name,
        version,
        source
      }
    })) as { readonly ok?: boolean; readonly error?: { readonly message?: string } }
    if (res?.ok === false) {
      setF(ui, 'dialogSlugError', res.error?.message ?? 'Failed to save governance asset')
      return true
    }
    const refreshed = await catalogRes.governance({ tenant: activeTenant })
    setF(catalog, 'governance', refreshed)
    setF(ui, 'dialogSlugError', '')
    setF(ui, 'govEditorOpen', false)
    setF(session, 'statusMessage', tConsole(locale, 'gov.savedToast'))
    return true
  }
  if (action === 'gov-open-preview' && input.value) {
    const list = (
      Array.isArray(catalog.get().governance) ? catalog.get().governance : []
    ) as readonly IGovAssetItem[]
    const found = list.find((item) => `${item.kind}:${item.id}` === input.value)
    const [rawKind, rawId] = input.value.split(':')
    const sourceCode =
      found?.source ?? found?.spec ?? buildDefineTemplate(rawKind ?? 'theme', rawId ?? 'custom')
    const extracted = extractDefineMetadata(sourceCode)
    const metaJson = extracted.valid
      ? JSON.stringify(
          {
            defineCall: extracted.defineCall,
            exports: extracted.exports,
            metadata: extracted.metadata
          },
          null,
          2
        )
      : extracted.error
    const previewPayload = `// Source (${rawKind ?? 'unit'})\n${sourceCode.trim()}\n\n// Auto-extracted Metadata\n${metaJson}`
    setF(ui, 'govActiveAssetKey', input.value)
    setF(ui, 'govActiveAssetName', input.name ?? rawId ?? input.value)
    setF(
      ui,
      'govActiveAssetMeta',
      `${rawKind} · ${u.assetScope ?? 'org'} · ${input.role ?? '1.0.0'}`
    )
    setF(ui, 'govActiveAssetSpec', previewPayload)
    setF(ui, 'govPreviewOpen', true)
    return true
  }
  if (action === 'gov-open-ship' && input.value) {
    setF(ui, 'govActiveAssetKey', input.value)
    setF(ui, 'govActiveAssetName', input.name ?? input.value)
    setF(ui, 'govActiveAssetMeta', input.role ?? '1.0.0')
    setF(ui, 'govShipBump', 'patch')
    setF(ui, 'govShipChannel', 'staging')
    setF(ui, 'dialogSlugError', '')
    setF(ui, 'govShipOpen', true)
    return true
  }
  if (action === 'gov-confirm-ship') {
    const key = String(u.govActiveAssetKey ?? '')
    const [rawKind, rawId] = key.split(':')
    const activeTenant = tenant || readLastTenant()
    if (!rawKind || !rawId || activeTenant === '') return true
    const scope = String(u.assetScope ?? 'org')
    const bump = String(u.govShipBump ?? 'patch')
    const channel = String(u.govShipChannel ?? 'staging')
    const res = (await catalogRes.mutate({
      path: `/api/t/${encodeURIComponent(activeTenant)}/cmd/governance.ship`,
      payload: {
        id: rawId,
        kind: rawKind,
        scope,
        ...(s.activeWorkspace ? { workspace: String(s.activeWorkspace) } : {}),
        ...(s.activeProject ? { project: String(s.activeProject) } : {}),
        bump,
        channel,
        name: String(u.govActiveAssetName ?? rawId),
        fallbackVersion: String(u.govActiveAssetMeta ?? '1.0.0')
      }
    })) as {
      readonly ok?: boolean
      readonly error?: { readonly message?: string }
      readonly asset?: { readonly version?: string; readonly channel?: string }
    }
    if (res?.ok === false) {
      const msg = res.error?.message ?? 'Failed to ship governance asset'
      setF(ui, 'dialogSlugError', msg)
      setF(session, 'errorMessage', msg)
      return true
    }
    const refreshed = await catalogRes.governance({ tenant: activeTenant })
    setF(catalog, 'governance', refreshed)
    setF(ui, 'dialogSlugError', '')
    setF(ui, 'govShipOpen', false)
    const nextVer = res?.asset?.version ?? bumpSemver(String(u.govActiveAssetMeta ?? '1.0.0'), bump)
    setF(
      session,
      'statusMessage',
      `${tConsole(locale, 'gov.shippedToast')}: ${nextVer} (${channel})`
    )
    return true
  }
  if (action === 'gov-delete-asset' && input.value) {
    const [rawKind, rawId] = input.value.split(':')
    const activeTenant = tenant || readLastTenant()
    if (!rawKind || !rawId || activeTenant === '') return true
    const scope = String(u.assetScope ?? 'org')
    const res = (await catalogRes.mutate({
      path: `/api/t/${encodeURIComponent(activeTenant)}/cmd/governance.delete`,
      payload: {
        id: rawId,
        kind: rawKind,
        scope,
        ...(s.activeWorkspace ? { workspace: String(s.activeWorkspace) } : {}),
        ...(s.activeProject ? { project: String(s.activeProject) } : {})
      }
    })) as { readonly ok?: boolean; readonly error?: { readonly message?: string } }
    if (res?.ok === false) {
      setF(session, 'errorMessage', res.error?.message ?? 'Failed to delete governance asset')
      return true
    }
    const refreshed = await catalogRes.governance({ tenant: activeTenant })
    setF(catalog, 'governance', refreshed)
    setF(session, 'statusMessage', tConsole(locale, 'gov.deletedToast'))
    return true
  }
  if (action === 'sync-project-governance') {
    const activeTenant = tenant || readLastTenant()
    const ws = String(s.activeWorkspace ?? '')
    const proj = String(s.activeProject ?? '')
    if (activeTenant === '' || ws === '' || proj === '') return true
    const res = (await catalogRes.mutate({
      path: `/api/t/${encodeURIComponent(activeTenant)}/w/${encodeURIComponent(ws)}/p/${encodeURIComponent(proj)}/cmd/governance.sync`,
      payload: { apply: true }
    })) as {
      readonly ok?: boolean
      readonly added?: readonly string[]
      readonly updated?: readonly string[]
      readonly error?: { readonly message?: string }
    }
    if (res?.ok === false) {
      setF(session, 'errorMessage', res.error?.message ?? 'Failed to sync upstream governance assets')
      return true
    }
    const nextMap = await catalogRes.projectMap({
      tenant: activeTenant,
      workspace: ws,
      project: proj
    })
    if (nextMap !== undefined) setF(catalog, 'projectMap', nextMap)
    const syncedCount = (res?.added?.length ?? 0) + (res?.updated?.length ?? 0)
    setF(session, 'errorMessage', '')
    setF(session, 'statusMessage', `${tConsole(locale, 'project.syncGovDone')} (${syncedCount})`)
    return true
  }
  if (action === 'open-link-folder') {
    setF(ui, 'menuOpen', false)
    setF(ui, 'tenantMenuOpen', false)
    setF(ui, 'linkCommandText', '')
    setF(ui, 'linkLocalOpen', true)
    const activeTenant = tenant || readLastTenant()
    const ws = String(s.activeWorkspace ?? '')
    const proj = String(s.activeProject ?? '')
    if (activeTenant === '' || ws === '' || proj === '') return true
    const res = (await catalogRes.mutate({
      path: `/api/t/${encodeURIComponent(activeTenant)}/w/${encodeURIComponent(ws)}/p/${encodeURIComponent(proj)}/cmd/link.mintCode`,
      payload: {}
    })) as { readonly ok?: boolean; readonly command?: string } | undefined
    if (res?.ok !== false && typeof res?.command === 'string' && res.command.trim() !== '') {
      setF(ui, 'linkCommandText', res.command.trim())
    }
    return true
  }
  return false
}

/** Runs one declarative UI interaction without any React component state hooks. */
export async function runUiAction(ctx: IUiActionCtx): Promise<void> {
  const input = ctx.detail ?? {}
  const { session, ui, forms } = ctx.stores
  const s = session.get()
  const u = ui.get()
  const f = forms.get()
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const userId = String(s.userId ?? '')
  const tenant = String(s.activeTenant ?? '')
  const action = input.action ?? ''

  if (
    action.startsWith('gov-') ||
    action === 'sync-project-governance' ||
    action === 'open-link-folder'
  ) {
    if (await handleGovernanceAction(ctx, action, input, locale, tenant)) return
  }

  if (action === 'toggle-rail') {
    setF(ui, 'railCollapsed', !u.railCollapsed)
    return
  }
  if (action === 'toggle-menu') {
    setF(ui, 'tenantMenuOpen', false)
    setF(ui, 'menuOpen', !u.menuOpen)
    return
  }
  if (action === 'toggle-tenant-menu') {
    setF(ui, 'menuOpen', false)
    setF(ui, 'tenantMenuOpen', !u.tenantMenuOpen)
    return
  }
  if (action === 'close-menus') {
    setF(ui, 'menuOpen', false)
    setF(ui, 'tenantMenuOpen', false)
    return
  }
  if (action === 'open-palette') {
    setF(ui, 'paletteQuery', '')
    setF(ui, 'paletteOpen', true)
    return
  }
  if (action === 'close-palette') {
    setF(ui, 'paletteOpen', false)
    return
  }
  if (action === 'toggle-theme') {
    const next: ConsoleThemeMode = s.theme === 'light' ? 'dark' : 'light'
    saveThemePreference(next, userId)
    setF(session, 'theme', next)
    return
  }
  if (action === 'set-theme') {
    const mode = (
      input.value === 'light' || input.value === 'system' ? input.value : 'dark'
    ) as ConsoleThemeMode
    saveThemePreference(mode, userId)
    setF(session, 'theme', mode)
    return
  }
  if (action === 'toggle-locale') {
    const next: ConsoleLocale = locale === 'zh' ? 'en' : 'zh'
    saveLocalePreference(next, userId)
    setF(session, 'locale', next)
    return
  }
  if (action === 'set-locale') {
    const next: ConsoleLocale = input.value === 'en' ? 'en' : 'zh'
    saveLocalePreference(next, userId)
    setF(session, 'locale', next)
    return
  }
  if (action === 'select-tenant' && input.value) {
    setF(ui, 'menuOpen', false)
    setF(ui, 'tenantMenuOpen', false)
    setF(session, 'activeTenant', input.value)
    saveLastTenant(input.value)
    navigateTo(`/t/${encodeURIComponent(input.value)}`)
    return
  }
  if (action === 'open-create-tenant') {
    setF(ui, 'menuOpen', false)
    setF(ui, 'tenantMenuOpen', false)
    const target = tenant || readLastTenant()
    if (target !== '') navigateTo(`/t/${encodeURIComponent(target)}/settings`)
    return
  }
  if (action === 'copy-text' && input.value) {
    try {
      await globalThis.navigator?.clipboard?.writeText(input.value)
    } catch {
      /* ignore clipboard permission errors in headless environments */
    }
    setF(session, 'statusMessage', tConsole(locale, 'project.linkCopied'))
    return
  }
  if (action === 'toggle-rail-domain' && input.value) {
    const next = String(u.expandedRailDomain ?? '') === input.value ? '' : input.value
    setF(ui, 'expandedRailDomain', next)
    return
  }
  if (action === 'open-governance-kind' && input.value) {
    const scope = s.activeProject ? 'project' : s.activeWorkspace ? 'workspace' : 'org'
    setF(ui, 'assetScope', scope)
    setF(ui, 'assetDomain', input.role ?? 'theme-preset')
    setF(ui, 'assetKindFilter', input.value)
    setF(ui, 'assetSearch', '')
    setF(ui, 'menuOpen', false)
    setF(ui, 'tenantMenuOpen', false)
    if (tenant !== '') navigateTo(`/t/${encodeURIComponent(tenant)}/governance`)
    return
  }
  if (action === 'open-governance-domain' && input.value) {
    const scope = s.activeProject ? 'project' : s.activeWorkspace ? 'workspace' : 'org'
    setF(ui, 'assetScope', scope)
    setF(ui, 'assetDomain', input.value)
    setF(ui, 'assetKindFilter', 'all')
    setF(ui, 'assetSearch', '')
    setF(ui, 'menuOpen', false)
    setF(ui, 'tenantMenuOpen', false)
    if (tenant !== '') navigateTo(`/t/${encodeURIComponent(tenant)}/governance`)
    return
  }
  if (action === 'navigate' && input.path) {
    setF(ui, 'menuOpen', false)
    setF(ui, 'tenantMenuOpen', false)
    setF(ui, 'paletteOpen', false)
    navigateTo(input.path)
    return
  }
  if (action === 'navigate-project-tab' && input.value) {
    const ws = String(s.activeWorkspace ?? '')
    const proj = String(s.activeProject ?? '')
    if (tenant !== '' && ws !== '' && proj !== '') {
      const base = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws)}/p/${encodeURIComponent(proj)}`
      const suffix = input.value === 'map' ? '' : `/${encodeURIComponent(input.value)}`
      navigateTo(`${base}${suffix}`)
    }
    return
  }
  if (action === 'navigate-home') {
    const resolved = tenant || readLastTenant()
    navigateTo(resolved ? `/t/${encodeURIComponent(resolved)}` : '/login')
    return
  }
  if (action === 'navigate-settings' && tenant !== '') {
    navigateTo(`/t/${encodeURIComponent(tenant)}/settings`)
    return
  }
  if (action === 'navigate-demo') {
    const rawMe = ctx.stores.catalog.get().me as
      | {
          readonly output?: { readonly tenants?: readonly Record<string, unknown>[] }
          readonly tenants?: readonly Record<string, unknown>[]
        }
      | undefined
    const tenants = rawMe?.output?.tenants ?? rawMe?.tenants ?? []
    const demoTenant = tenants.find((t) => t.name === 'Demo' || t.id === 'demo')
    const demoId =
      typeof demoTenant?.id === 'string' && demoTenant.id !== '' ? demoTenant.id : 'demo'
    navigateTo(`/t/${encodeURIComponent(demoId)}`)
    return
  }
  if (action === 'open-edit-role' && input.value) {
    setF(ui, 'selectedMemberId', input.value)
    setF(ui, 'selectedMemberName', input.name ?? input.value)
    setF(ui, 'selectedMemberRole', input.role ?? 'member')
    setF(ui, 'editRoleOpen', true)
    return
  }
  if (action === 'open-edit-grant' && input.value) {
    const rawWs = ctx.stores.catalog.get().workspaces
    const firstWs =
      Array.isArray(rawWs) &&
      typeof (rawWs[0] as { readonly id?: string } | undefined)?.id === 'string'
        ? (rawWs[0] as { readonly id: string }).id
        : ''
    setF(ui, 'selectedMemberId', input.value)
    setF(ui, 'selectedMemberName', input.name ?? input.value)
    setF(ui, 'grantWorkspaceId', String(s.activeWorkspace || firstWs))
    setF(ui, 'grantAccess', 'write')
    setF(ui, 'editGrantOpen', true)
    return
  }
  if (action === 'open-dialog' && input.dialog) {
    setF(ui, 'menuOpen', false)
    setF(ui, 'tenantMenuOpen', false)
    setF(ui, 'dialogNameError', '')
    setF(ui, 'dialogSlugError', '')
    setF(ui, 'advancedSlugOpen', false)
    setF(ui, 'slugTouched', false)
    setF(ui, input.dialog, true)
    return
  }
  if (action === 'close-dialog' && input.dialog) {
    setF(ui, 'dialogNameError', '')
    setF(ui, 'dialogSlugError', '')
    setF(ui, input.dialog, false)
    return
  }
  if (action === 'close-dialog-if-ok' && input.dialog) {
    if (
      String(s.errorMessage ?? '').trim() === '' &&
      String(u.dialogNameError ?? '').trim() === '' &&
      String(u.dialogSlugError ?? '').trim() === ''
    ) {
      setF(ui, input.dialog, false)
    }
    return
  }
  if (action === 'toggle-advanced') {
    setF(ui, 'advancedSlugOpen', !u.advancedSlugOpen)
    return
  }
  if (action === 'dismiss-toast') {
    setF(ui, 'dismissedToast', input.value ?? String(s.statusMessage ?? ''))
    return
  }
  if (action === 'ws-title-change') {
    const next = String(input.value ?? '')
    setF(ui, 'dialogNameError', '')
    setF(forms, 'newWorkspaceTitle', next)
    if (!u.slugTouched && next.trim() !== '') {
      setF(forms, 'newWorkspaceId', deriveSlugFromTitle(next, 'ws'))
    }
    return
  }
  if (action === 'proj-title-change') {
    const next = String(input.value ?? '')
    setF(ui, 'dialogNameError', '')
    setF(forms, 'newProjectTitle', next)
    if (!u.slugTouched && next.trim() !== '') {
      setF(forms, 'newProjectId', deriveSlugFromTitle(next, 'proj'))
    }
    return
  }
  if (action === 'copy-title-change') {
    const next = String(input.value ?? '')
    setF(ui, 'dialogNameError', '')
    setF(forms, 'copyTargetTitle', next)
    if (!u.slugTouched && next.trim() !== '') {
      setF(forms, 'copyTargetProject', deriveSlugFromTitle(next, 'copy'))
    }
    return
  }
  if (action === 'validate-ws') {
    const title = String(f.newWorkspaceTitle ?? '').trim()
    const slug =
      String(f.newWorkspaceId ?? '').trim() ||
      (title !== '' ? deriveSlugFromTitle(title, 'ws') : '')
    if (title === '') {
      setF(ui, 'dialogNameError', tConsole(locale, 'workspace.nameRequired'))
      focusByFieldId('create-ws-name')
      return
    }
    if (!SLUG_PATTERN.test(slug)) {
      setF(ui, 'dialogSlugError', tConsole(locale, 'workspace.slugInvalid'))
      setF(ui, 'advancedSlugOpen', true)
      focusByFieldId('create-ws-slug')
      return
    }
    setF(forms, 'newWorkspaceId', slug)
    return
  }
  if (action === 'validate-proj') {
    const title = String(f.newProjectTitle ?? '').trim()
    const slug =
      String(f.newProjectId ?? '').trim() ||
      (title !== '' ? deriveSlugFromTitle(title, 'proj') : '')
    if (title === '') {
      setF(ui, 'dialogNameError', tConsole(locale, 'project.nameRequired'))
      focusByFieldId('create-proj-name')
      return
    }
    if (!SLUG_PATTERN.test(slug)) {
      setF(ui, 'dialogSlugError', tConsole(locale, 'project.errInvalidSlug'))
      setF(ui, 'advancedSlugOpen', true)
      focusByFieldId('create-proj-slug')
      return
    }
    setF(forms, 'newProjectId', slug)
    return
  }
  if (action === 'validate-copy') {
    const title = String(f.copyTargetTitle ?? '').trim()
    const slug =
      String(f.copyTargetProject ?? '').trim() ||
      (title !== '' ? deriveSlugFromTitle(title, 'copy') : '')
    if (title === '') {
      setF(ui, 'dialogNameError', tConsole(locale, 'project.nameRequired'))
      focusByFieldId('copy-proj-title')
      return
    }
    if (!SLUG_PATTERN.test(slug)) {
      setF(ui, 'dialogSlugError', tConsole(locale, 'project.errInvalidSlug'))
      setF(ui, 'advancedSlugOpen', true)
      focusByFieldId('copy-proj-slug')
      return
    }
    setF(forms, 'copyTargetProject', slug)
    return
  }
  if (action === 'set-data-tab') {
    const next = input.value === 'models' ? 'models' : 'resources'
    setF(ui, 'dataTab', next)
    if (typeof globalThis.location === 'object') {
      navigateTo(`${globalThis.location.pathname}?tab=${next}`)
    }
    return
  }
  if (action === 'select-map-node') {
    setF(ui, 'selectedNodeId', String(input.value ?? ''))
    return
  }
  if (action === 'set-local-depth') {
    setF(ui, 'localGraphDepth', Number(input.depth ?? 0))
    return
  }
  if (action === 'copy-address' && input.value) {
    if (typeof globalThis.navigator === 'object' && globalThis.navigator.clipboard !== undefined) {
      void globalThis.navigator.clipboard.writeText(input.value).catch(() => undefined)
    }
    setF(session, 'statusMessage', tConsole(locale, 'assets.copied'))
  }
}

export default defineEffect({
  run: 'runUiAction',
  reads: ['session', 'ui', 'forms', 'catalog'],
  writes: ['session', 'ui', 'forms', 'catalog'],
  resources: ['catalog']
})
