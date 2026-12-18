/**
 * Shared body and click handling of the side-navigation rows: `shadcn:nav-item` (a link) and
 * `shadcn:nav-toggle` (a button opening a group) show the same glyph, label and count.
 */
import type { MouseEvent } from 'react'
import { iconGlyph } from './icon-glyphs.ts'

/** What a navigation row shows. */
export type INavItemBody = {
  /** Glyph name, one of the `shadcn:icon` names; an unknown or absent name shows no glyph. */
  readonly icon?: string
  readonly label?: string
  /** Short count at the end of the row; an empty count takes no space. */
  readonly count?: string
}

/** Glyph, label and count of one navigation row. */
export function NavItemBody(props: INavItemBody) {
  /** Glyph component for the requested name. */
  const Glyph = iconGlyph(props.icon)
  return (
    <>
      <Glyph data-slot="nav-item-icon" aria-hidden="true" />
      <span data-slot="nav-item-label">{props.label}</span>
      <span data-slot="nav-item-count">{props.count}</span>
    </>
  )
}

/**
 * Whether a click on a link row is a plain left click the app should handle itself. A click with a
 * modifier key or another button opens a new tab or window, which the browser does on its own.
 */
function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

/** Hands a plain click on a link row to `onPress` instead of loading the page. */
export function pressNavLink(
  event: MouseEvent<HTMLAnchorElement>,
  onPress: (() => void) | undefined
): void {
  if (onPress === undefined || !isPlainClick(event)) return
  event.preventDefault()
  onPress()
}

/** `aria-current` value of a row: `page` for the row of the shown page, none otherwise. */
export function navCurrent(current: boolean | undefined): 'page' | undefined {
  return current === true ? 'page' : undefined
}
