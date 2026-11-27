/**
 * Data tab projection: lists stores (with persist/scope metadata), resource operations (data
 * sources), derives, and Addendum 18 project Integrations cards + derived `package.json`.
 */
import { defineDerive } from '@migaia/part-host'
import { studioMessages } from '../messages/studio.ts'
import type { IDeriveItem, ISourceItem, IState, IStoreCardItem } from '../types.ts'
import type { IProjectIntegrationItem } from '../types-ext.ts'

/** View model for one `shadcn:tianshu-integration-card` item in the Data panel. */
export type IIntegrationCardView = {
  readonly id: string
  readonly name: string
  readonly category: string
  readonly version: string
  readonly statusLabel: string
  readonly statusTone: string
  readonly packages: readonly { readonly name: string; readonly version: string }[]
  readonly usedByLabel: string
  readonly enabled: boolean
  readonly toggleLabel: string
  readonly disabled: boolean
  readonly disabledReason: string
}

/** Projects stores, resource operations, derives, and project integrations. */
export function computeDataView(stores: {
  readonly project: {
    readonly state: IState | undefined
    readonly integrations?: readonly IProjectIntegrationItem[]
    readonly derivedPackageJson?: Record<string, unknown> | null
    readonly integrationsError?: string
  }
  readonly ui?: { readonly locale?: 'en' | 'zh' }
}) {
  const state = stores.project.state
  const catalog = studioMessages[stores.ui?.locale ?? 'en'] ?? studioMessages.en
  const rawIntegrations = stores.project.integrations ?? []
  const readOnly = state?.readOnly === true

  const integrations: IIntegrationCardView[] = rawIntegrations.map((item) => {
    const statusLabel =
      item.status === 'blocked'
        ? catalog.integrationBlocked
        : item.status === 'deprecated'
          ? catalog.integrationDeprecated
          : catalog.integrationApproved
    const statusTone =
      item.status === 'blocked' ? 'danger' : item.status === 'deprecated' ? 'warn' : 'ok'
    const usedByLabel =
      item.referrers.length > 0 ? item.referrers.join(', ') : ''
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      version: item.lockedVersion ?? item.version,
      statusLabel,
      statusTone,
      packages: item.packages,
      usedByLabel,
      enabled: item.enabled,
      toggleLabel: item.enabled ? catalog.integrationDisable : catalog.integrationEnable,
      disabled: readOnly || (!item.enabled && item.status === 'blocked'),
      disabledReason: readOnly
        ? catalog.readOnlyBadge
        : !item.enabled && item.status === 'blocked'
          ? catalog.integrationBlocked
          : ''
    }
  })

  const derivedPackageJsonText = stores.project.derivedPackageJson
    ? JSON.stringify(stores.project.derivedPackageJson, null, 2)
    : ''

  if (!state) {
    return {
      stores: [] as IStoreCardItem[],
      sources: [] as ISourceItem[],
      derives: [] as IDeriveItem[],
      integrations,
      hasIntegrations: integrations.length > 0,
      derivedPackageJsonText,
      integrationsError: stores.project.integrationsError ?? ''
    }
  }

  const storeItems: IStoreCardItem[] = []
  const sourceItems: ISourceItem[] = []
  const deriveItems: IDeriveItem[] = []

  for (const u of state.units) {
    if (u.kind === 'store') {
      storeItems.push({
        id: u.id,
        path: u.path,
        testid: `store-${u.id}`,
        scope: u.config?.scope ?? 'app',
        persist: u.config?.persist,
        fields: state.storeShapes[u.id] ?? [],
        config: u.config
      })
    } else if (u.kind === 'resource') {
      for (const op of Object.keys(u.config?.operations ?? {})) {
        const key = `${u.id}.${op}`
        sourceItems.push({ id: key, resource: u.id, op, path: u.path, testid: `source-${key}` })
      }
    } else if (u.kind === 'derive') {
      deriveItems.push({ id: u.id, path: u.path, reads: u.config?.reads ?? [] })
    }
  }

  return {
    stores: storeItems,
    sources: sourceItems,
    derives: deriveItems,
    integrations,
    hasIntegrations: integrations.length > 0,
    derivedPackageJsonText,
    integrationsError: stores.project.integrationsError ?? ''
  }
}

export default defineDerive({
  reads: [
    'project.state',
    'project.integrations',
    'project.derivedPackageJson',
    'project.integrationsError',
    'ui.locale'
  ],
  compute: 'computeDataView'
})
