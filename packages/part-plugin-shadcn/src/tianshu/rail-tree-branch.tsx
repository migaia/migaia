import type { CSSProperties, MouseEvent, ReactElement } from 'react'
import { cn } from '../lib/utils.ts'
import { toneDotClass } from './mark.tsx'
import type { ITianshuRailProject, ITianshuRailWorkspace } from './types.ts'

/** Prevents full-page reload on plain primary-button anchor clicks when an SPA handler is present. */
function handleSpaAnchorClick(e: MouseEvent<HTMLAnchorElement>, handler?: () => void): void {
  if (handler === undefined) return
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  handler()
}

/** Renders one leaf project row inside a workspace subtree. */
function RailProjectRow(props: { readonly project: ITianshuRailProject }): ReactElement {
  const { project } = props
  /** Active-state class list for the project row anchor or button. */
  const rowClassName = cn('ts-node', project.active ? 'ts-active' : undefined)
  /** Shared label and optional status-dot content inside the row control. */
  const rowContent = (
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
          className={rowClassName}
          aria-current={project.active ? 'page' : undefined}
        >
          {rowContent}
        </a>
      ) : (
        <button type="button" onClick={project.onClick} className={rowClassName}>
          {rowContent}
        </button>
      )}
    </li>
  )
}

/** Renders one workspace branch and its optional connected project children. */
export function RailWorkspaceBranch(props: {
  readonly workspace: ITianshuRailWorkspace
}): ReactElement {
  const { workspace } = props
  /** Combined node classes reflecting active and on-path states. */
  const branchClassName = cn(
    'ts-node',
    workspace.active ? 'ts-active' : undefined,
    workspace.onPath ? 'ts-on-path' : undefined
  )
  /** Child project list normalized to an empty array when omitted. */
  const projects = workspace.projects ?? []
  /** Index of the active child project used to size the lit vertical connector line. */
  const activeChildIndex = projects.findIndex((p) => p.active === true)
  /** CSS variable setting the accent highlight height on the subtree connector. */
  const litStyle =
    activeChildIndex >= 0
      ? ({ '--lit': `${activeChildIndex * 32 + 18}px` } as CSSProperties)
      : undefined
  /** Shared workspace title and optional numeric count badge. */
  const branchContent = (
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
          className={branchClassName}
          aria-current={workspace.active ? 'page' : undefined}
        >
          {branchContent}
        </a>
      ) : (
        <button type="button" onClick={workspace.onClick} className={branchClassName}>
          {branchContent}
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
