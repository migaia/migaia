/**
 * Normative Tenant Settings page (`console-tenant-settings-view`) built on
 * `TianshuPageHead`, `TianshuSettingsSection`, `TianshuFormField`, `TianshuFormFooter`,
 * `TianshuDangerZone`, and `TianshuDialog`: matches the 天枢 "设置页" reference screen.
 */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuDangerZone,
  TianshuDialog,
  TianshuFormField,
  TianshuFormFooter,
  TianshuPageHead,
  TianshuSettingsSection
} from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsoleTenantSettingsView`. */
type IConsoleTenantSettingsViewProps = {
  readonly tenant?: string
  readonly locale?: string
  readonly displayName?: string
  readonly email?: string
  readonly me?: unknown
  readonly newTenantName?: string
  readonly renameTenantName?: string
  readonly onNewTenantNameChange?: (value: string) => void
  readonly onRenameTenantNameChange?: (value: string) => void
  readonly onCreateTenant?: () => void
  readonly onRenameTenant?: () => void
} & IRootProps

/** Resolves the current tenant's display name to prefill Tenant Settings (R8). */
function resolveSettingsTenantName(props: IConsoleTenantSettingsViewProps, locale: string): string {
  const tenantId = props.tenant ?? ''
  const root = props.me as
    | {
        readonly output?: {
          readonly user?: { readonly displayName?: string; readonly email?: string }
          readonly tenants?: readonly Record<string, unknown>[]
        }
        readonly user?: { readonly displayName?: string; readonly email?: string }
        readonly tenants?: readonly Record<string, unknown>[]
      }
    | undefined
  const tenants = root?.output?.tenants ?? root?.tenants ?? []
  const user = root?.output?.user ?? root?.user
  const userName = (props.displayName || user?.displayName || props.email || user?.email || '').trim()
  for (const item of tenants) {
    if (item.id !== tenantId) continue
    const rawName = typeof item.name === 'string' ? item.name.trim() : ''
    if (rawName === 'Demo' || tenantId === 'demo') return tConsole(locale, 'tenant.demoLabel')
    if (
      rawName !== '' &&
      rawName !== tenantId &&
      (item.kind === 'team' || (!rawName.endsWith(' 的空间') && !rawName.endsWith("'s space")))
    ) {
      return rawName
    }
  }
  if (userName !== '') {
    return tConsole(locale, 'tenant.personalWorkspace').replace('{name}', userName)
  }
  return ''
}

/** Submits the General / Rename Tenant section cleanly. */
function submitRenameForm(
  event: FormEvent<HTMLFormElement>,
  props: IConsoleTenantSettingsViewProps
): void {
  event.preventDefault()
  if ((props.renameTenantName ?? '').trim() === '') return
  props.onRenameTenant?.()
}

/** Submits the Create Team Tenant section cleanly. */
function submitCreateTeamForm(
  event: FormEvent<HTMLFormElement>,
  props: IConsoleTenantSettingsViewProps
): void {
  event.preventDefault()
  if ((props.newTenantName ?? '').trim() === '') return
  props.onCreateTenant?.()
}

export default definePart({
  component: 'ConsoleTenantSettingsView',
  props: {
    tenant: 'string',
    locale: 'string',
    displayName: 'string',
    email: 'string',
    me: 'object',
    newTenantName: 'string',
    renameTenantName: 'string'
  },
  events: ['newTenantNameChange', 'renameTenantNameChange', 'createTenant', 'renameTenant'],
  eventPayloads: {
    newTenantNameChange: 'string',
    renameTenantNameChange: 'string',
    createTenant: { type: 'shape', fields: {} },
    renameTenant: { type: 'shape', fields: {} }
  }
})

/** Normative two-column tenant settings page with General, Team Upgrade, and Danger Zone. */
export function ConsoleTenantSettingsView(props: IConsoleTenantSettingsViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Active tenant slug. */
  const tenant = props.tenant ?? ''
  /** Resolved current tenant name used to prefill the General input (R8). */
  const resolvedTenantName = resolveSettingsTenantName(props, locale)
  /** Effective display value for the tenant name input. */
  const effectiveTenantName =
    props.renameTenantName !== undefined && props.renameTenantName !== ''
      ? props.renameTenantName
      : resolvedTenantName
  /** Whether the destructive danger-zone confirmation dialog is open. */
  const [dangerOpen, setDangerOpen] = useState(false)

  return (
    <div
      {...(props.attrs as object)}
      style={{ ...props.style, display: 'grid', gap: 'var(--s8)', maxWidth: '1040px' }}
      data-testid="console-tenant-settings-view"
    >
      <TianshuPageHead
        title={tConsole(locale, 'tenant.settingsTitle')}
        subtitle={tConsole(locale, 'settings.tenantSubtitle')}
      />

      <div className="ts-settings">
        <TianshuSettingsSection
          title={tConsole(locale, 'settings.basicTitle')}
          description={tConsole(locale, 'settings.basicDesc')}
        >
          <form className="ts-form" onSubmit={(e) => submitRenameForm(e, props)}>
            <TianshuFormField label={tConsole(locale, 'settings.tenantNameLabel')}>
              <input
                type="text"
                className="ts-input"
                placeholder={tConsole(locale, 'settings.tenantNameExample')}
                value={effectiveTenantName}
                onChange={(e) => props.onRenameTenantNameChange?.(e.target.value)}
              />
            </TianshuFormField>

            <TianshuFormField
              label={tConsole(locale, 'settings.tenantSlugLabel')}
              help={tConsole(locale, 'settings.tenantSlugHelp')}
            >
              <input type="text" className="ts-input ts-mono" value={tenant} disabled />
            </TianshuFormField>

            <TianshuFormFooter
              secondaryAction={
                <button
                  type="button"
                  className="ts-btn ts-btn-ghost"
                  onClick={() => props.onRenameTenantNameChange?.('')}
                >
                  {tConsole(locale, 'delivery.cancel')}
                </button>
              }
              primaryAction={
                <button
                  type="submit"
                  className="ts-btn ts-btn-primary"
                  data-testid="tenant-settings-save-btn"
                >
                  {tConsole(locale, 'settings.saveBtn')}
                </button>
              }
            />
          </form>
        </TianshuSettingsSection>

        <TianshuSettingsSection
          title={tConsole(locale, 'settings.teamTitle')}
          description={tConsole(locale, 'settings.teamDesc')}
        >
          <form className="ts-form" onSubmit={(e) => submitCreateTeamForm(e, props)}>
            <TianshuFormField label={tConsole(locale, 'settings.newTeamLabel')}>
              <input
                type="text"
                className="ts-input"
                placeholder={tConsole(locale, 'settings.newTeamExample')}
                value={props.newTenantName ?? ''}
                onChange={(e) => props.onNewTenantNameChange?.(e.target.value)}
              />
            </TianshuFormField>

            <TianshuFormFooter
              primaryAction={
                <button type="submit" className="ts-btn" data-testid="tenant-create-team-btn">
                  {tConsole(locale, 'tenant.createBtn')}
                </button>
              }
            />
          </form>
        </TianshuSettingsSection>

        <TianshuDangerZone
          title={tConsole(locale, 'settings.dangerTitle')}
          description={tConsole(locale, 'settings.dangerDesc')}
          action={
            <button
              type="button"
              className="ts-btn ts-btn-danger"
              data-testid="tenant-danger-btn"
              onClick={() => setDangerOpen(true)}
            >
              {tConsole(locale, 'settings.dangerAction')}
            </button>
          }
        />
      </div>

      <TianshuDialog
        open={dangerOpen}
        title={tConsole(locale, 'settings.dangerConfirmTitle')}
        description={tConsole(locale, 'settings.dangerConfirmDesc')}
        onClose={() => setDangerOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => setDangerOpen(false)}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button
              type="button"
              className="ts-btn ts-btn-danger"
              onClick={() => setDangerOpen(false)}
            >
              {tConsole(locale, 'delivery.confirm')}
            </button>
          </>
        }
      >
        <div className="ts-muted" style={{ fontSize: '13px' }}>
          {tConsole(locale, 'settings.dangerConfirmDesc')}
        </div>
      </TianshuDialog>
    </div>
  )
}
