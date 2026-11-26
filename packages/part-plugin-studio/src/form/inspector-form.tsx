/**
 * Studio node-layer inspector form component (`form/inspector-form.tsx`): Displays the 10-source
 * binding picker, read-only behavior-derived ARIA attributes, and inline style hook validation
 * errors without relying on unstyled raw controls.
 */
import type { ReactElement } from 'react'
import type { IPageNode } from '@migaia/part-host'
import { BINDING_SOURCE_KINDS, buildAriaLayerRows, type IBindingSourceKind } from './layers.ts'

/** Props accepted by `StudioLayerInspector`. */
export type IStudioLayerInspectorProps = {
  readonly node: IPageNode
  readonly selectedSource?: IBindingSourceKind
  readonly styleErrors?: Readonly<Record<string, string>>
  readonly onSelectSource?: (kind: IBindingSourceKind) => void
}

/** Renders the inspector panel for one selected page node across data sources, ARIA, and style. */
export function StudioLayerInspector(props: IStudioLayerInspectorProps): ReactElement {
  /** ARIA rows computed from both `node.behavior` (read-only) and explicit `node.aria`. */
  const ariaRows = buildAriaLayerRows(props.node)
  /** Ordered style entries configured on the node. */
  const styleEntries = Object.entries(props.node.style ?? {})
  /** Validation error messages keyed by style property name. */
  const styleErrors = props.styleErrors ?? {}

  return (
    <section
      data-studio-inspector={props.node.id}
      style={{
        display: 'grid',
        gap: '12px',
        padding: '12px',
        background: 'var(--studio-surface, #ffffff)',
        color: 'var(--studio-ink, #111827)'
      }}
    >
      <div data-layer-section="bind" role="group" aria-label="Data source picker">
        {BINDING_SOURCE_KINDS.map((kind) => (
          <span
            key={kind}
            role="option"
            aria-selected={props.selectedSource === kind}
            data-binding-source={kind}
          >
            {kind}
          </span>
        ))}
      </div>

      <div data-layer-section="aria" role="group" aria-label="ARIA attributes">
        {ariaRows.map((row) => (
          <div
            key={row.key}
            data-aria-key={row.key}
            data-readonly={row.readOnly ? 'true' : 'false'}
            data-aria-source={row.source}
          >
            <span>{row.key}</span>
            <span aria-readonly={row.readOnly ? 'true' : undefined}>{String(row.value)}</span>
          </div>
        ))}
      </div>

      <div data-layer-section="style" role="group" aria-label="Style hooks">
        {styleEntries.map(([prop, val]) => (
          <div key={prop} data-style-prop={prop}>
            <span>{prop}</span>
            <span>{String(val)}</span>
            {styleErrors[prop] !== undefined ? (
              <span role="alert" data-style-error={prop}>
                {styleErrors[prop]}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  )
}
