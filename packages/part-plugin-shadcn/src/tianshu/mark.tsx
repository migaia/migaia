import type { ReactElement, ReactNode } from 'react'
import { TianshuIcon, type TianshuIconName } from './icons.tsx'
import type { ITianshuRailNavItem, ITianshuTone } from './types.ts'

/** Infers a normative rail icon name when the caller omits both `icon` and `iconName`. */
function inferRailIconName(id: string): TianshuIconName {
  /** Lowercased nav identifier used for matching canonical console routes. */
  const lower = id.toLowerCase()
  if (lower.includes('member') || lower.includes('user') || lower.includes('token')) return 'users'
  if (lower.includes('preset') || lower.includes('layer') || lower.includes('catalog')) {
    return 'layers'
  }
  if (lower.includes('audit') || lower.includes('log') || lower.includes('activity')) return 'log'
  if (lower.includes('setting') || lower.includes('gear') || lower.includes('tenant')) return 'gear'
  if (lower.includes('logout') || lower.includes('signout')) return 'logout'
  return 'grid'
}

/** Resolves a crisp inline SVG icon for every tenant/rail navigation item. */
export function resolveRailNavIcon(item: ITianshuRailNavItem): ReactNode {
  if (item.icon !== undefined) return item.icon
  return <TianshuIcon name={item.iconName ?? inferRailIconName(item.id)} />
}

/** Maps a semantic tone to its normative `.ts-dot-*` class name. */
export function toneDotClass(tone: ITianshuTone | undefined): string {
  if (tone === 'ok') return 'ts-dot ts-dot-ok'
  if (tone === 'warn') return 'ts-dot ts-dot-warn'
  if (tone === 'danger') return 'ts-dot ts-dot-danger'
  if (tone === 'accent') return 'ts-dot ts-dot-acc'
  return 'ts-dot'
}

/** Props for `TianshuMark`. */
export type ITianshuMarkProps = {
  readonly size?: number
  readonly className?: string
}

/** Normative Tianshu polar-star SVG brand mark. */
export function TianshuMark(props: ITianshuMarkProps): ReactElement {
  /** Icon pixel dimension. */
  const size = props.size ?? 20
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={props.className}
    >
      <circle cx="10" cy="10" r="2.6" fill="var(--accent)" />
      <circle cx="10" cy="10" r="6.5" fill="none" stroke="var(--line)" strokeWidth="1" />
      <line x1="10" y1="10" x2="16.5" y2="4" stroke="var(--accent)" strokeWidth="1.2" />
      <circle cx="16.5" cy="4" r="1.4" fill="var(--text-2)" />
    </svg>
  )
}
