/**
 * Pure React runtime layout primitives exported by `@migaia/part-layouts` for generated TSX code:
 * `LayoutShell`, `LayoutSidebar`, `LayoutStack`, `LayoutGrid`, `FreeCanvas`, and `LayoutSplit`.
 * Depends exclusively on `react` with zero blueprint interpreter or `@migaia/part-host` imports.
 */
import type { CSSProperties, ReactNode } from 'react'

/** Safe HTML/ARIA/data attributes forwarded onto a layout container root. */
export type ILayoutAttrs = Readonly<Record<string, unknown>>

/** Common props shared by every layout primitive. */
export type ILayoutBaseProps = {
  /** Child elements rendered inside the layout container. */
  readonly children?: ReactNode
  /** Optional CSS class names applied to the container. */
  readonly className?: string
  /** Optional inline styles merged over layout defaults. */
  readonly style?: CSSProperties
  /** Optional `aria-*` and `data-*` attributes emitted by codegen. */
  readonly attrs?: ILayoutAttrs
}

/** Props for `LayoutShell` (`layout:shell`). */
export type ILayoutShellProps = ILayoutBaseProps

/** Props for `LayoutSidebar` (`layout:sidebar`). */
export type ILayoutSidebarProps = ILayoutBaseProps & {
  /** Sidebar placement edge (`'left'` or `'right'`, default `'left'`). */
  readonly side?: 'left' | 'right' | unknown
}

/** Props for `LayoutStack` (`layout:stack`). */
export type ILayoutStackProps = ILayoutBaseProps & {
  /** Flex axis direction (`'row'` or `'column'`, default `'column'`). */
  readonly direction?: 'row' | 'column' | unknown
  /** Spacing between items in pixels or CSS length string. */
  readonly gap?: number | string | unknown
}

/** Props for `LayoutGrid` (`layout:grid`). */
export type ILayoutGridProps = ILayoutBaseProps & {
  /** Number of equal-width grid columns (default `2`). */
  readonly columns?: number | unknown
  /** Spacing between grid cells in pixels or CSS length string. */
  readonly gap?: number | string | unknown
}

/** Props for `FreeCanvas` (`layout:free-canvas`). */
export type IFreeCanvasProps = ILayoutBaseProps & {
  /** Minimum canvas height in pixels or CSS length string (default `480`). */
  readonly height?: number | string | unknown
}

/** Props for `LayoutSplit` (`layout:split`). */
export type ILayoutSplitProps = ILayoutBaseProps & {
  /** Split orientation (`'horizontal'` or `'vertical'`, default `'horizontal'`). */
  readonly direction?: 'horizontal' | 'vertical' | unknown
}

/** Extracts safe `aria-*`, `data-*`, `id`, and `role` attributes in O(n). */
function pickDomAttrs(attrs: ILayoutAttrs | undefined): Record<string, string | number | boolean> {
  if (!attrs) return {}
  /** Filtered DOM-safe attribute map. */
  const out: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue
    if (
      key.startsWith('aria-') ||
      key.startsWith('data-') ||
      key === 'id' ||
      key === 'role' ||
      key === 'title'
    ) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        out[key] = value
      } else {
        out[key] = String(value)
      }
    }
  }
  return out
}

/** Converts a numeric pixel count or CSS length string into a CSS length value. */
function toCssLength(value: unknown, fallback?: string): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return `${value}px`
  if (typeof value === 'string' && value.trim() !== '') return value
  return fallback
}

/** Normalizes a sidebar edge value to `'left'` or `'right'`. */
function resolveSidebarSide(value: unknown): 'left' | 'right' {
  return value === 'right' ? 'right' : 'left'
}

/** Normalizes a stack direction value to `'row'` or `'column'`. */
function resolveStackDirection(value: unknown): 'row' | 'column' {
  return value === 'row' ? 'row' : 'column'
}

/** Normalizes a split direction value to `'horizontal'` or `'vertical'`. */
function resolveSplitDirection(value: unknown): 'horizontal' | 'vertical' {
  return value === 'vertical' ? 'vertical' : 'horizontal'
}

/** Normalizes a grid column count to a positive integer (default `2`). */
function resolveColumns(value: unknown): number {
  /** Parsed numeric candidate. */
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 2
}

/** Full-height application shell layout container (`layout:shell`). */
export function LayoutShell(props: ILayoutShellProps): ReactNode {
  /** Merged inline style for the shell container. */
  const mergedStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
    width: '100%',
    boxSizing: 'border-box',
    ...props.style
  }
  return (
    <div
      data-slot="layout-shell"
      className={props.className}
      style={mergedStyle}
      {...pickDomAttrs(props.attrs)}
    >
      {props.children}
    </div>
  )
}

/** Docked sidebar region (`layout:sidebar`) supporting `'left'` and `'right'` placement. */
export function LayoutSidebar(props: ILayoutSidebarProps): ReactNode {
  /** Resolved sidebar edge (`'left'` or `'right'`). */
  const side = resolveSidebarSide(props.side)
  /** Merged inline style for the sidebar landmark. */
  const mergedStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    order: side === 'right' ? 1 : 0,
    boxSizing: 'border-box',
    ...props.style
  }
  return (
    <aside
      aria-label="Sidebar"
      data-slot="layout-sidebar"
      data-side={side}
      className={props.className}
      style={mergedStyle}
      {...pickDomAttrs(props.attrs)}
    >
      {props.children}
    </aside>
  )
}

/** Linear flex stack container (`layout:stack`) with dynamic `direction` and `gap`. */
export function LayoutStack(props: ILayoutStackProps): ReactNode {
  /** Resolved flex axis (`'row'` or `'column'`). */
  const direction = resolveStackDirection(props.direction)
  /** Resolved CSS gap value. */
  const gap = toCssLength(props.gap)
  /** Merged inline style for the stack container. */
  const mergedStyle: CSSProperties = {
    display: 'flex',
    flexDirection: direction,
    ...(gap !== undefined ? { gap } : {}),
    boxSizing: 'border-box',
    ...props.style
  }
  return (
    <div
      data-slot="layout-stack"
      data-direction={direction}
      className={props.className}
      style={mergedStyle}
      {...pickDomAttrs(props.attrs)}
    >
      {props.children}
    </div>
  )
}

/** Multi-column CSS grid container (`layout:grid`) with dynamic `columns` and `gap`. */
export function LayoutGrid(props: ILayoutGridProps): ReactNode {
  /** Resolved positive column count. */
  const columns = resolveColumns(props.columns)
  /** Resolved CSS gap value. */
  const gap = toCssLength(props.gap)
  /** Merged inline style for the grid container. */
  const mergedStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    ...(gap !== undefined ? { gap } : {}),
    boxSizing: 'border-box',
    ...props.style
  }
  return (
    <div
      data-slot="layout-grid"
      data-columns={columns}
      className={props.className}
      style={mergedStyle}
      {...pickDomAttrs(props.attrs)}
    >
      {props.children}
    </div>
  )
}

/** Free-positioning canvas container (`layout:free-canvas`) for absolute child placement. */
export function FreeCanvas(props: IFreeCanvasProps): ReactNode {
  /** Resolved minimum canvas height. */
  const minHeight = toCssLength(props.height, '480px')
  /** Merged inline style for the positioning surface. */
  const mergedStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    minHeight,
    boxSizing: 'border-box',
    ...props.style
  }
  return (
    <div
      data-slot="free-canvas"
      className={props.className}
      style={mergedStyle}
      {...pickDomAttrs(props.attrs)}
    >
      {props.children}
    </div>
  )
}

/** Two-or-more pane split container (`layout:split`) with `'horizontal'` or `'vertical'` axis. */
export function LayoutSplit(props: ILayoutSplitProps): ReactNode {
  /** Resolved split orientation (`'horizontal'` or `'vertical'`). */
  const direction = resolveSplitDirection(props.direction)
  /** Merged inline style for the split container. */
  const mergedStyle: CSSProperties = {
    display: 'flex',
    flexDirection: direction === 'vertical' ? 'column' : 'row',
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    boxSizing: 'border-box',
    ...props.style
  }
  return (
    <div
      data-slot="layout-split"
      data-direction={direction}
      className={props.className}
      style={mergedStyle}
      {...pickDomAttrs(props.attrs)}
    >
      {props.children}
    </div>
  )
}
