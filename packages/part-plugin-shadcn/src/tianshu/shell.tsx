import type { CSSProperties, ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuIcon, type TianshuIconName } from './icons.tsx'
import type {
  ITianshuCrumb,
  ITianshuRailNavItem,
  ITianshuRailProject,
  ITianshuRailWorkspace,
  ITianshuTone
} from './types.ts'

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

/** Resolves a crisp inline SVG icon for every rail navigation item. */
function resolveRailNavIcon(item: ITianshuRailNavItem): ReactNode {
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

/** Props for `TianshuCrumbs`. */
export type ITianshuCrumbsProps = {
  readonly items: readonly ITianshuCrumb[]
  readonly ariaLabel?: string
  readonly className?: string
}

/** Connected-point breadcrumb trail rendered inside the 56px header or 48px editor bar. */
export function TianshuCrumbs(props: ITianshuCrumbsProps): ReactElement {
  return (
    <nav className={cn('ts-crumbs', props.className)} aria-label={props.ariaLabel}>
      {props.items.map((item, idx) => (
        <span key={item.id} className="inline-flex items-center gap-[var(--s2)]">
          {idx > 0 ? <span className="ts-link" aria-hidden="true" /> : null}
          {item.href !== undefined ? (
            <a
              href={item.href}
              onClick={item.onClick}
              className={cn('ts-seg', item.current ? 'ts-seg-cur' : undefined)}
              aria-current={item.current ? 'page' : undefined}
            >
              <span className="ts-dot" aria-hidden="true" />
              {item.label}
            </a>
          ) : (
            <span className={cn('ts-seg', item.current ? 'ts-seg-cur' : undefined)}>
              <span className="ts-dot" aria-hidden="true" />
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  )
}

/** Renders one project row inside a workspace subtree. */
function RailProjectRow(props: { readonly project: ITianshuRailProject }): ReactElement {
  /** Project descriptor. */
  const { project } = props
  /** Shared node classes. */
  const cls = cn('ts-node', project.active ? 'ts-active' : undefined)
  /** Inner label + optional status dot. */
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
          onClick={project.onClick}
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
  /** Workspace descriptor. */
  const { workspace } = props
  /** Branch node classes. */
  const cls = cn(
    'ts-node',
    workspace.active ? 'ts-active' : undefined,
    workspace.onPath ? 'ts-on-path' : undefined
  )
  /** Child project list rendered underneath this workspace on all views. */
  const projects = workspace.projects ?? []
  /** Index of the currently active child project, if any. */
  const activeChildIndex = projects.findIndex((p) => p.active === true)
  /** Inline CSS custom property illuminating the branch hairline down to the active child. */
  const litStyle =
    activeChildIndex >= 0
      ? ({ '--lit': `${activeChildIndex * 32 + 18}px` } as CSSProperties)
      : undefined
  /** Branch inner label + optional numeric count. */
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
          onClick={workspace.onClick}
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
  readonly sectionLabel: string
  readonly workspaces: readonly ITianshuRailWorkspace[]
  readonly emptyHint?: ReactNode
  readonly navItems?: readonly ITianshuRailNavItem[]
  readonly ariaLabel?: string
  readonly className?: string
}

/**
 * Normative 248px fixed pivot rail with tenant switcher, connected workspace/project tree, and
 * bottom nav. Never renders primary-styled buttons inside the rail so the single viewport primary
 * remains in the page head.
 */
export function TianshuRailTree(props: ITianshuRailTreeProps): ReactElement {
  /** Avatar monogram character derived from tenant display name. */
  const avatarChar = (props.tenantAvatar ?? props.tenantName.trim().slice(0, 1)) || 'T'
  return (
    <aside className={cn('ts-rail', props.className)} aria-label={props.ariaLabel}>
      <div className="ts-brand">
        <TianshuMark size={20} />
        <b>{props.brandTitle ?? '天枢'}</b>
      </div>
      <button type="button" className="ts-tenant-switch" onClick={props.onTenantClick}>
        <div className="ts-avatar">{avatarChar}</div>
        <div className="ts-meta">
          <span className="truncate font-medium">{props.tenantName}</span>
          {props.tenantMeta !== undefined ? <small>{props.tenantMeta}</small> : null}
        </div>
        <TianshuIcon name="chevrons" className="ml-auto text-[var(--text-3)]" />
      </button>
      <div className="ts-rail-sec">{props.sectionLabel}</div>
      {props.workspaces.length > 0 ? (
        <ul className="ts-tree">
          {props.workspaces.map((ws) => (
            <RailWorkspaceBranch key={ws.id} workspace={ws} />
          ))}
        </ul>
      ) : (
        <div className="px-[var(--s4)] py-[var(--s3)] text-[13px] ts-faint">{props.emptyHint}</div>
      )}
      {props.navItems !== undefined && props.navItems.length > 0 ? (
        <nav className="ts-rail-nav">
          {props.navItems.map((item) =>
            item.href !== undefined ? (
              <a
                key={item.id}
                href={item.href}
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
              >
                {resolveRailNavIcon(item)}
                <span>{item.label}</span>
              </a>
            ) : (
              <button key={item.id} type="button" onClick={item.onClick}>
                {resolveRailNavIcon(item)}
                <span>{item.label}</span>
              </button>
            )
          )}
        </nav>
      ) : null}
    </aside>
  )
}

/** Props for `TianshuHeaderBar`. */
export type ITianshuHeaderBarProps = {
  readonly crumbs: readonly ITianshuCrumb[]
  readonly crumbsAriaLabel?: string
  readonly searchPlaceholder?: string
  readonly searchShortcut?: string
  readonly onSearchClick?: () => void
  readonly rightSlot?: ReactNode
  readonly className?: string
}

/**
 * Normative sticky 56px header bar with connected-point crumbs, ⌘K search trigger, and utility
 * controls.
 */
export function TianshuHeaderBar(props: ITianshuHeaderBarProps): ReactElement {
  return (
    <header className={cn('ts-header', props.className)}>
      <TianshuCrumbs items={props.crumbs} ariaLabel={props.crumbsAriaLabel} />
      {props.searchPlaceholder !== undefined ? (
        <button type="button" className="ts-search" onClick={props.onSearchClick}>
          <TianshuIcon name="search" />
          <span>{props.searchPlaceholder}</span>
          <span className="ts-kbd">{props.searchShortcut ?? '⌘K'}</span>
        </button>
      ) : null}
      {props.rightSlot}
    </header>
  )
}

/** Props for `TianshuPageHead`. */
export type ITianshuPageHeadProps = {
  readonly title: string
  readonly subtitle?: ReactNode
  readonly secondaryAction?: ReactNode
  readonly primaryAction?: ReactNode
  readonly className?: string
}

/**
 * Normative page head: 24px/600 title, subtitle, and right-aligned actions with a single primary
 * slot.
 */
export function TianshuPageHead(props: ITianshuPageHeadProps): ReactElement {
  return (
    <div className={cn('ts-page-head', props.className)}>
      <div>
        <h1>{props.title}</h1>
        {props.subtitle !== undefined ? <p>{props.subtitle}</p> : null}
      </div>
      {props.secondaryAction !== undefined || props.primaryAction !== undefined ? (
        <div className="ts-actions">
          {props.secondaryAction}
          {props.primaryAction}
        </div>
      ) : null}
    </div>
  )
}

/** Props for `TianshuAppShell`. */
export type ITianshuAppShellProps = {
  readonly rail: ReactNode
  readonly header: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/**
 * Normative two-column app shell (`248px` rail + sticky header + `1180px` max-width content
 * column).
 */
export function TianshuAppShell(props: ITianshuAppShellProps): ReactElement {
  return (
    <div className={cn('ts-app', props.className)}>
      {props.rail}
      <main className="ts-main">
        {props.header}
        <div className="ts-page">{props.children}</div>
      </main>
    </div>
  )
}
