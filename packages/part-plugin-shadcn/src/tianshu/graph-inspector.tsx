import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuSegmentedControl } from './segmented-control.tsx'
import type {
  ITianshuContractRow,
  ITianshuGraphInspectorProps,
  ITianshuGraphRelationItem
} from './graph-inspector-types.ts'

export type { ITianshuContractRow, ITianshuGraphInspectorProps, ITianshuGraphRelationItem }

/** Renders one relation group inside the Obsidian-like graph inspector panel. */
function RelationGroup(props: {
  readonly title?: string
  readonly items?: readonly ITianshuGraphRelationItem[]
  readonly onSelect?: (id: string) => void
}): ReactElement | null {
  if (props.items === undefined || props.items.length === 0) return null
  return (
    <div className="grid gap-[var(--s2)]">
      {props.title !== undefined ? <div className="ts-label">{props.title}</div> : null}
      <div className="grid gap-[4px]">
        {props.items.map((rel, index) => (
          <button
            key={`${rel.edgeKind ?? ''}:${rel.id ?? ''}:${index}`}
            type="button"
            className="ts-menu-item"
            onClick={() => props.onSelect?.(rel.id)}
          >
            {rel.mono === true ? (
              <code className="ts-mono font-mono truncate">{rel.label}</code>
            ) : (
              <span className="truncate">{rel.label}</span>
            )}
            <span className="ts-menu-end ts-mono">{rel.edgeKind}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Obsidian-like 3D metadata graph right-side inspector panel (zero hardcoded text). */
export function TianshuGraphInspector(props: ITianshuGraphInspectorProps): ReactElement {
  return (
    <aside className={cn('ts-panel grid gap-[var(--s4)] content-start', props.className)}>
      <div className="flex items-start justify-between gap-[var(--s2)]">
        <div className="grid gap-[4px] min-w-0">
          <span className="ts-tag w-max">{props.kindLabel}</span>
          <h3 className="m-0 text-[16px] font-semibold truncate">
            {props.titleMono === true ? (
              <code className="ts-mono font-mono font-semibold">{props.title}</code>
            ) : (
              props.title
            )}
          </h3>
        </div>
        {props.onClose !== undefined ? (
          <button
            type="button"
            className="ts-btn ts-btn-sm ts-btn-ghost"
            aria-label={props.closeLabel}
            onClick={props.onClose}
          >
            ×
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-[var(--s2)]">
        <code className="ts-mono truncate flex-1">{props.address}</code>
        {props.onCopyAddress !== undefined && props.copyLabel !== undefined ? (
          <button
            type="button"
            className="ts-btn ts-btn-sm ts-btn-ghost"
            onClick={props.onCopyAddress}
          >
            {props.copyLabel}
          </button>
        ) : null}
      </div>
      {props.location !== undefined ? (
        <button
          type="button"
          className="ts-disclosure ts-mono text-left truncate"
          onClick={props.onOpenLocation}
        >
          {props.location}
        </button>
      ) : null}
      {props.description !== undefined ? (
        <p className="m-0 text-[13px] ts-muted">{props.description}</p>
      ) : null}
      {props.preview}
      {props.contractRows !== undefined && props.contractRows.length > 0 ? (
        <div className="grid gap-[var(--s2)]">
          {props.contractLabel !== undefined ? (
            <div className="ts-label">{props.contractLabel}</div>
          ) : null}
          <div className="ts-kv">
            {props.contractRows.map((row, index) => (
              <div key={row.id ?? `${row.label}:${index}`} className="contents">
                <span className="ts-muted">{row.label}</span>
                <span className="ts-mono truncate">{row.value}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {props.depthOptions !== undefined &&
      props.depthOptions.length > 0 &&
      props.onDepthChange !== undefined ? (
        <div className="flex items-center justify-between gap-[var(--s2)]">
          {props.depthLabel !== undefined ? (
            <span className="ts-label">{props.depthLabel}</span>
          ) : null}
          <TianshuSegmentedControl
            items={props.depthOptions}
            value={props.depth ?? props.depthOptions[0]!.id}
            onChange={props.onDepthChange}
            ariaLabel={props.depthLabel}
          />
        </div>
      ) : null}
      <RelationGroup
        title={props.incomingLabel}
        items={props.incoming}
        onSelect={props.onSelectNode}
      />
      <RelationGroup
        title={props.outgoingLabel}
        items={props.outgoing}
        onSelect={props.onSelectNode}
      />
      <RelationGroup title={props.usedByLabel} items={props.usedBy} onSelect={props.onSelectNode} />
      {props.onOpenEditor !== undefined || props.onPointAgent !== undefined ? (
        <div className="ts-form-foot">
          {props.onPointAgent !== undefined && props.pointAgentLabel !== undefined ? (
            <button
              type="button"
              className="ts-btn ts-btn-sm ts-btn-ghost"
              onClick={props.onPointAgent}
            >
              {props.pointAgentLabel}
            </button>
          ) : null}
          {props.onOpenEditor !== undefined && props.openEditorLabel !== undefined ? (
            <button type="button" className="ts-btn ts-btn-sm" onClick={props.onOpenEditor}>
              {props.openEditorLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </aside>
  )
}
