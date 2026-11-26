/** Normative Tenant Settings view (`console-tenant-settings-view`). */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuDangerZone,
  TianshuDialog,
  TianshuFormField,
  TianshuFormFooter,
  TianshuPageHead,
  TianshuSettingsSection
} from '@migaia/part-plugin-shadcn'
import { resolveSettingsTenantName, submitSimpleForm } from '../helpers/list-views-data.ts'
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

export default definePart({
  component: 'ConsoleTenantSettingsView',
  props: { tenant: 'string', locale: 'string', displayName: 'string', email: 'string', me: 'object', newTenantName: 'string', renameTenantName: 'string' },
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
  const locale = props.locale === 'en' ? 'en' : 'zh'
  const tenant = props.tenant ?? ''
  const resolvedTenantName = resolveSettingsTenantName(props.me, tenant, props.displayName ?? '', props.email ?? '', locale)
  const effectiveTenantName =
    props.renameTenantName !== undefined && props.renameTenantName !== '' ? props.renameTenantName : resolvedTenantName
  const [dangerOpen, setDangerOpen] = useState(false)

  return (
    <div {...(props.attrs as object)} style={{ ...props.style, display: 'grid', gap: 'var(--s8)', maxWidth: '1040px' }} data-testid="console-tenant-settings-view">
      <TianshuPageHead title={tConsole(locale, 'tenant.settingsTitle')} subtitle={tConsole(locale, 'settings.tenantSubtitle')} />
      <div className="ts-settings">
        <TianshuSettingsSection title={tConsole(locale, 'settings.basicTitle')} description={tConsole(locale, 'settings.basicDesc')}>
          <form className="ts-form" onSubmit={(e) => submitSimpleForm(e, props.renameTenantName ?? '', props.onRenameTenant)}>
            <TianshuFormField label={tConsole(locale, 'settings.tenantNameLabel')}>
              <input type="text" className="ts-input" placeholder={tConsole(locale, 'settings.tenantNameExample')} value={effectiveTenantName} onChange={(e) => props.onRenameTenantNameChange?.(e.target.value)} />
            </TianshuFormField>
            <TianshuFormField label={tConsole(locale, 'settings.tenantSlugLabel')} help={tConsole(locale, 'settings.tenantSlugHelp')}>
              <input type="text" className="ts-input ts-mono" value={tenant} disabled />
            </TianshuFormField>
            <TianshuFormFooter
              secondaryAction={<button type="button" className="ts-btn ts-btn-ghost" onClick={() => props.onRenameTenantNameChange?.('')}>{tConsole(locale, 'delivery.cancel')}</button>}
              primaryAction={<button type="submit" className="ts-btn ts-btn-primary" data-testid="tenant-settings-save-btn">{tConsole(locale, 'settings.saveBtn')}</button>}
            />
          </form>
        </TianshuSettingsSection>
        <TianshuSettingsSection title={tConsole(locale, 'settings.teamTitle')} description={tConsole(locale, 'settings.teamDesc')}>
          <form className="ts-form" onSubmit={(e) => submitSimpleForm(e, props.newTenantName ?? '', props.onCreateTenant)}>
            <TianshuFormField label={tConsole(locale, 'settings.newTeamLabel')}>
              <input type="text" className="ts-input" placeholder={tConsole(locale, 'settings.newTeamExample')} value={props.newTenantName ?? ''} onChange={(e) => props.onNewTenantNameChange?.(e.target.value)} />
            </TianshuFormField>
            <TianshuFormFooter primaryAction={<button type="submit" className="ts-btn" data-testid="tenant-create-team-btn">{tConsole(locale, 'tenant.createBtn')}</button>} />
          </form>
        </TianshuSettingsSection>
        <TianshuDangerZone
          title={tConsole(locale, 'settings.dangerTitle')}
          description={tConsole(locale, 'settings.dangerDesc')}
          action={<button type="button" className="ts-btn ts-btn-danger" data-testid="tenant-danger-btn" onClick={() => setDangerOpen(true)}>{tConsole(locale, 'settings.dangerAction')}</button>}
        />
      </div>
      <TianshuDialog
        open={dangerOpen}
        title={tConsole(locale, 'settings.dangerConfirmTitle')}
        description={tConsole(locale, 'settings.dangerConfirmDesc')}
        onClose={() => setDangerOpen(false)}
        footer={
          <>
            <button type="button" className="ts-btn ts-btn-ghost" onClick={() => setDangerOpen(false)}>{tConsole(locale, 'delivery.cancel')}</button>
            <button type="button" className="ts-btn ts-btn-danger" onClick={() => setDangerOpen(false)}>{tConsole(locale, 'delivery.confirm')}</button>
          </>
        }
      >
        <div className="ts-muted" style={{ fontSize: '13px' }}>{tConsole(locale, 'settings.dangerConfirmDesc')}</div>
      </TianshuDialog>
    </div>
  )
}
