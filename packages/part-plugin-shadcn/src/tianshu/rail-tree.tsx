import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuIcon } from './icons.tsx'
import { TianshuMark } from './mark.tsx'
import { RailWorkspaceBranch } from './rail-tree-branch.tsx'
import type { ITianshuRailNavItem, ITianshuRailWorkspace } from './types.ts'

/** Props for `TianshuRailTree`. */
export type ITianshuRailTreeProps = {
  readonly brandTitle?: string
  readonly tenantName: string
  readonly tenantMeta?: string
  readonly tenantAvatar?: string
  readonly onTenantClick?: () => void
  readonly tenantMenuOpen?: boolean
  readonly tenantMenu?: ReactNode
  readonly sectionLabel: string
  readonly workspaces: readonly ITianshuRailWorkspace[]
  readonly emptyHint?: ReactNode
  readonly navItems?: readonly ITianshuRailNavItem[]
  readonly ariaLabel?: string
  readonly className?: string
  readonly style?: Readonly<Record<string, string | number>>
}

/** Normative 248px fixed pivot rail: brand row, interactive tenant card, and workspace tree. */
export function TianshuRailTree(props: ITianshuRailTreeProps): ReactElement {
  /** Avatar monogram character derived from tenant display name. */
  const avatarChar = (props.tenantAvatar ?? props.tenantName.trim().slice(0, 1)) || 'T'
  /** Collapses rail height to its header block when no tree or empty hint is rendered. */
  const compactHeaderOnly = props.workspaces.length === 0 && !props.emptyHint
  /** Computed inline style overriding full-viewport rail height for compact header mode. */
  const asideStyle = compactHeaderOnly
    ? { height: 'auto', minHeight: 0, flex: 'none', borderRight: 0, ...props.style }
    : props.style
  return (
    <aside
      className={cn('ts-rail', props.className)}
      style={asideStyle}
      aria-label={props.ariaLabel}
    >
      <div className="ts-brand">
        <TianshuMark size={20} />
        {props.brandTitle !== undefined ? <b>{props.brandTitle}</b> : null}
      </div>
      <div className="ts-tenant-wrap">
        <button
          type="button"
          className="ts-tenant-switch"
          aria-haspopup="menu"
          aria-expanded={props.tenantMenuOpen === true}
          onClick={props.onTenantClick}
        >
          <div className="ts-avatar">{avatarChar}</div>
          <div className="ts-meta">
            <span className="truncate font-medium">{props.tenantName}</span>
            {props.tenantMeta !== undefined ? <small>{props.tenantMeta}</small> : null}
          </div>
          <TianshuIcon name="chevrons" className="ml-auto text-[var(--text-3)]" />
        </button>
        {props.tenantMenu !== undefined ? (
          <div className="ts-tenant-popover">{props.tenantMenu}</div>
        ) : null}
      </div>
      {props.sectionLabel ? <div className="ts-rail-sec">{props.sectionLabel}</div> : null}
      {props.workspaces.length > 0 ? (
        <ul className="ts-tree">
          {props.workspaces.map((ws) => (
            <RailWorkspaceBranch key={ws.id} workspace={ws} />
          ))}
        </ul>
      ) : props.emptyHint ? (
        <div className="px-[var(--s4)] py-[var(--s3)] text-[13px] ts-faint">{props.emptyHint}</div>
      ) : null}
    </aside>
  )
}
