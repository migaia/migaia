import type { CSSProperties, MouseEvent, ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuIcon } from './icons.tsx'
import { TianshuMark, toneDotClass } from './mark.tsx'
import type { ITianshuRailNavItem, ITianshuRailProject, ITianshuRailWorkspace } from './types.ts'

/** Prevents full-page reload on plain primary-button anchor clicks when an SPA handler is present. */
function handleSpaAnchorClick(e: MouseEvent<HTMLAnchorElement>, handler?: () => void): void {
  if (handler === undefined) return
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  handler()
}

/** Renders one project row inside a workspace subtree. */
function RailProjectRow(props: { readonly project: ITianshuRailProject }): ReactElement {
  const { project } = props
  const cls = cn('ts-node', project.active ? 'ts-active' : undefined)
  const inner = (
    <>
      <span className="truncate">{project.name}</span>
      {project.statusTone !== undefined ? (
        <span className="ts-count">
          <span className={toneDotClass(project.statusTone)} />
        </span>
      ) : null}
    </>
  )
  return (
    <li>
      {project.href !== undefined ? (
        <a
          href={project.href}
          onClick={(e) => handleSpaAnchorClick(e, project.onClick)}
          className={cls}
          aria-current={project.active ? 'page' : undefined}
        >
          {inner}
        </a>
      ) : (
        <button type="button" onClick={project.onClick} className={cls}>
          {inner}
        </button>
      )}
    </li>
  )
}

/** Renders one workspace branch and its optional connected project children. */
function RailWorkspaceBranch(props: { readonly workspace: ITianshuRailWorkspace }): ReactElement {
  const { workspace } = props
  const cls = cn(
    'ts-node',
    workspace.active ? 'ts-active' : undefined,
    workspace.onPath ? 'ts-on-path' : undefined
  )
  const projects = workspace.projects ?? []
  const activeChildIndex = projects.findIndex((p) => p.active === true)
  const litStyle =
    activeChildIndex >= 0
      ? ({ '--lit': `${activeChildIndex * 32 + 18}px` } as CSSProperties)
      : undefined
  const inner = (
    <>
      <span className="truncate">{workspace.name}</span>
      {workspace.count !== undefined ? (
        <span className="ts-count ts-num">{workspace.count}</span>
      ) : null}
    </>
  )
  return (
    <li>
      {workspace.href !== undefined ? (
        <a
          href={workspace.href}
          onClick={(e) => handleSpaAnchorClick(e, workspace.onClick)}
          className={cls}
          aria-current={workspace.active ? 'page' : undefined}
        >
          {inner}
        </a>
      ) : (
        <button type="button" onClick={workspace.onClick} className={cls}>
          {inner}
        </button>
      )}
      {projects.length > 0 ? (
        <ul className={cn('ts-sub', activeChildIndex >= 0 ? 'ts-lit' : undefined)} style={litStyle}>
          {projects.map((project) => (
            <RailProjectRow key={project.id} project={project} />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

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
  const compactHeaderOnly = props.workspaces.length === 0 && !props.emptyHint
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
