import { useEffect, type ReactElement } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuIcon } from './icons.tsx'
import { resolveRailNavIcon } from './mark.tsx'
import type { ITianshuRailNavItem, ITianshuTenantMenuItem } from './types.ts'

/** Subscribes to Escape-key presses to dismiss an open menu popover. */
export function subscribeMenuEscape(onClose: () => void): () => void {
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

/** Normative tenant switcher & tenant-level navigation popover opened from the rail tenant card. */
export function TianshuTenantMenu(props: ITianshuTenantMenuProps): ReactElement | null {
  useEffect(() => {
    if (!props.open || props.onClose === undefined) return
    return subscribeMenuEscape(props.onClose)
  }, [props.open, props.onClose])

  if (!props.open) return null
  const pages = props.tenantPages ?? []

  return (
    <div
      className={cn('ts-menu', props.className)}
      role="menu"
      aria-label={props.ariaLabel ?? props.switchSectionLabel}
    >
      <div className="ts-menu-sec">{props.switchSectionLabel}</div>
      {props.tenants.map((tenant) => {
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
