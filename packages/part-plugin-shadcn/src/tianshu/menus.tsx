import { useEffect, type ReactElement } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuSegmentedControl } from './editor.tsx'
import { TianshuIcon } from './icons.tsx'
import { resolveRailNavIcon } from './shell.tsx'
import type { ITianshuRailNavItem, ITianshuSegmentOption, ITianshuTenantMenuItem } from './types.ts'

/** Subscribes to Escape-key presses to dismiss an open menu popover. */
function subscribeMenuEscape(onClose: () => void): () => void {
  /** Window keydown handler closing the menu on Escape. */
  const listener = {
    handleEvent(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
  }
  window.addEventListener('keydown', listener)
  return () => window.removeEventListener('keydown', listener)
}

/** Props for `TianshuTenantMenu`. */
export type ITianshuTenantMenuProps = {
  readonly open: boolean
  readonly onClose?: () => void
  readonly switchSectionLabel: string
  readonly tenants: readonly ITianshuTenantMenuItem[]
  readonly createTenantLabel?: string
  readonly onCreateTenant?: () => void
  readonly currentTenantLabel?: string
  readonly tenantPages?: readonly ITianshuRailNavItem[]
  readonly ariaLabel?: string
  readonly className?: string
}

/**
 * Normative tenant switcher & tenant-level navigation popover opened by clicking the rail tenant
 * card: lists all accessible tenants (marking Demo read-only), "Create team tenant", and the
 * current tenant's pages (Members & Tokens, Presets, Audit, Settings).
 */
export function TianshuTenantMenu(props: ITianshuTenantMenuProps): ReactElement | null {
  useEffect(() => {
    if (!props.open || props.onClose === undefined) return
    return subscribeMenuEscape(props.onClose)
  }, [props.open, props.onClose])

  if (!props.open) return null

  /** Tenant-level navigation items rendered below the divider. */
  const pages = props.tenantPages ?? []

  return (
    <div
      className={cn('ts-menu', props.className)}
      role="menu"
      aria-label={props.ariaLabel ?? props.switchSectionLabel}
    >
      <div className="ts-menu-sec">{props.switchSectionLabel}</div>
      {props.tenants.map((tenant) => {
        /** Monogram character for compact 22px menu avatar. */
        const avatarChar = (tenant.avatar ?? tenant.name.trim().slice(0, 1)) || 'T'
        return (
          <button
            key={tenant.id}
            type="button"
            role="menuitem"
            className="ts-menu-item"
            onClick={() => {
              tenant.onSelect()
              props.onClose?.()
            }}
          >
            <span className="ts-avatar ts-avatar-sm">{avatarChar}</span>
            <span className="truncate">{tenant.name}</span>
            {tenant.active === true ? (
              <span className="ts-menu-end">
                <span className="ts-dot ts-dot-acc" aria-hidden="true" />
              </span>
            ) : tenant.readOnly === true && tenant.readOnlyLabel !== undefined ? (
              <span className="ts-menu-end ts-tag">{tenant.readOnlyLabel}</span>
            ) : null}
          </button>
        )
      })}
      {props.onCreateTenant !== undefined && props.createTenantLabel !== undefined ? (
        <button
          type="button"
          role="menuitem"
          className="ts-menu-item"
          onClick={() => {
            props.onCreateTenant?.()
            props.onClose?.()
          }}
        >
          <TianshuIcon name="plus" />
          <span>{props.createTenantLabel}</span>
        </button>
      ) : null}
      {pages.length > 0 ? (
        <>
          <div className="ts-menu-sep" role="separator" />
          {props.currentTenantLabel !== undefined ? (
            <div className="ts-menu-sec">{props.currentTenantLabel}</div>
          ) : null}
          {pages.map((item) =>
            item.href !== undefined ? (
              <a
                key={item.id}
                href={item.href}
                role="menuitem"
                aria-current={item.active === true ? 'page' : undefined}
                className={cn(
                  'ts-menu-item',
                  item.active === true ? 'ts-menu-item-active' : undefined
                )}
                onClick={() => {
                  item.onClick?.()
                  props.onClose?.()
                }}
              >
                {resolveRailNavIcon(item)}
                <span>{item.label}</span>
              </a>
            ) : (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className={cn(
                  'ts-menu-item',
                  item.active === true ? 'ts-menu-item-active' : undefined
                )}
                onClick={() => {
                  item.onClick?.()
                  props.onClose?.()
                }}
              >
                {resolveRailNavIcon(item)}
                <span>{item.label}</span>
              </button>
            )
          )}
        </>
      ) : null}
    </div>
  )
}

/** Props for `TianshuAvatarMenu`. */
export type ITianshuAvatarMenuProps = {
  readonly open: boolean
  readonly onClose?: () => void
  readonly userName: string
  readonly userEmail?: string
  readonly themeLabel: string
  readonly themeValue: string
  readonly themeOptions: readonly ITianshuSegmentOption[]
  readonly onThemeChange: (id: string) => void
  readonly localeLabel: string
  readonly localeValue: string
  readonly localeOptions: readonly ITianshuSegmentOption[]
  readonly onLocaleChange: (id: string) => void
  readonly profileLabel?: string
  readonly profileHref?: string
  readonly onProfileClick?: () => void
  readonly signOutLabel?: string
  readonly onSignOut?: () => void
  readonly ariaLabel?: string
  readonly className?: string
}

/**
 * Normative user-level avatar menu opened from the top-right header avatar: displays name & email,
 * segmented theme control, segmented language control, Profile, and Sign out.
 */
export function TianshuAvatarMenu(props: ITianshuAvatarMenuProps): ReactElement | null {
  useEffect(() => {
    if (!props.open || props.onClose === undefined) return
    return subscribeMenuEscape(props.onClose)
  }, [props.open, props.onClose])

  if (!props.open) return null

  return (
    <div
      className={cn('ts-menu ts-menu-user', props.className)}
      role="menu"
      aria-label={props.ariaLabel ?? props.userName}
    >
      <div className="ts-menu-row">
        <span className="grid min-w-0">
          <b className="truncate text-[var(--text)]">{props.userName}</b>
          {props.userEmail !== undefined ? (
            <span className="ts-faint truncate text-[12px]">{props.userEmail}</span>
          ) : null}
        </span>
      </div>
      <div className="ts-menu-sep" role="separator" />
      <div className="ts-menu-row">
        <span>{props.themeLabel}</span>
        <TianshuSegmentedControl
          items={props.themeOptions}
          value={props.themeValue}
          onChange={props.onThemeChange}
          ariaLabel={props.themeLabel}
        />
      </div>
      <div className="ts-menu-row">
        <span>{props.localeLabel}</span>
        <TianshuSegmentedControl
          items={props.localeOptions}
          value={props.localeValue}
          onChange={props.onLocaleChange}
          ariaLabel={props.localeLabel}
        />
      </div>
      <div className="ts-menu-sep" role="separator" />
      {props.profileLabel !== undefined && props.profileHref !== undefined ? (
        <a
          href={props.profileHref}
          role="menuitem"
          className="ts-menu-item"
          onClick={() => {
            props.onProfileClick?.()
            props.onClose?.()
          }}
        >
          <span>{props.profileLabel}</span>
        </a>
      ) : props.profileLabel !== undefined && props.onProfileClick !== undefined ? (
        <button
          type="button"
          role="menuitem"
          className="ts-menu-item"
          onClick={() => {
            props.onProfileClick?.()
            props.onClose?.()
          }}
        >
          <span>{props.profileLabel}</span>
        </button>
      ) : null}
      {props.signOutLabel !== undefined && props.onSignOut !== undefined ? (
        <button
          type="button"
          role="menuitem"
          className="ts-menu-item"
          onClick={() => {
            props.onSignOut?.()
            props.onClose?.()
          }}
        >
          <span>{props.signOutLabel}</span>
        </button>
      ) : null}
    </div>
  )
}
