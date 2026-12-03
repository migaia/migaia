/**
 * Studio relationship graph panel component (`panels/graph-panel.tsx`): Displays query results from
 * `queryGraphPanel` and wires reader entries to highlight the corresponding node on the canvas.
 */
import type { ReactElement } from 'react'
import type { IGraphHighlightTarget, IGraphPanelQueryResult } from './graph.ts'

/** Props accepted by `StudioGraphPanel`. */
export type IStudioGraphPanelProps = {
  readonly result: IGraphPanelQueryResult
  readonly activeNodeId?: string
  readonly onHighlightNode?: (target: IGraphHighlightTarget) => void
}

/** Renders the Studio graph panel showing query metadata and clickable canvas reader entries. */
export function StudioGraphPanel(props: IStudioGraphPanelProps): ReactElement {
  /** Clickable reader items rendered in a single pass. */
  const items: ReactElement[] = []
  for (const target of props.result.highlightTargets) {
    items.push(
      <li
        key={target.graphKey}
        data-graph-node-id={target.nodeId}
        data-graph-page-id={target.pageId}
        data-graph-via={target.via ?? ''}
        data-active={props.activeNodeId === target.nodeId ? 'true' : 'false'}
      >
        <span>{target.nodeId}</span>
        {target.label !== undefined ? <span>{target.label}</span> : null}
      </li>
    )
  }

  return (
    <section
      data-graph-panel={props.result.kind}
      data-graph-target={props.result.targetId}
      data-graph-reader-count={props.result.highlightTargets.length}
    >
      <header>
        {props.result.kind}:{' '}
        {props.result.targetTitle !== undefined ? (
          <span>{props.result.targetTitle}</span>
        ) : (
          <code className="font-mono">{props.result.targetId}</code>
        )}
      </header>
      <ul data-graph-readers="true">{items}</ul>
    </section>
  )
}
