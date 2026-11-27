import { useEffect, useRef, type ReactElement, type RefObject } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuSegmentedControl } from './segmented-control.tsx'
import { subscribeMenuEscape } from './tenant-menu.tsx'
import type { ITianshuSegmentOption } from './types.ts'

/**
 * Subscribes to `pointerdown` outside `menuRef` (ignoring the avatar trigger button) to close the
 * menu.
 */
function subscribeMenuOutsideClick(
  menuRef: RefObject<HTMLDivElement | null>,
  onClose: () => void
): () => void {
  if (typeof document === 'undefined') return () => {}
  const onPointerDown = (ev: PointerEvent): void => {
    const target = ev.target as Element | null
    if (target === null) return
    if (menuRef.current !== null && menuRef.current.contains(target)) return
    if (target.closest('[data-testid="user-menu-trigger"]') !== null) return
    onClose()
  }
  document.addEventListener('pointerdown', onPointerDown, true)
  return () => document.removeEventListener('pointerdown', onPointerDown, true)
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

/** Normative user-level avatar menu opened from the top-right header avatar. */
export function TianshuAvatarMenu(props: ITianshuAvatarMenuProps): ReactElement | null {
  /** Root element reference used to detect outside-click dismissal. */
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!props.open || props.onClose === undefined) return
    const offEscape = subscribeMenuEscape(props.onClose)
    const offOutside = subscribeMenuOutsideClick(menuRef, props.onClose)
    return () => {
      offEscape()
      offOutside()
    }
  }, [props.open, props.onClose])

  if (!props.open) return null

  return (
    <div
      ref={menuRef}
      className={cn('ts-menu ts-menu-user', props.className)}
      role="menu"
      aria-label={props.ariaLabel ?? props.userName}
    >
      <div className="ts-menu-row">
        <div className="ts-menu-user-info">
          <b className="truncate text-[var(--text)]">{props.userName}</b>
          {props.userEmail !== undefined ? (
            <span className="ts-faint truncate text-[12px]">{props.userEmail}</span>
          ) : null}
        </div>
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
