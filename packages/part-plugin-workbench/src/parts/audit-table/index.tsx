/** Reusable audit log table (`workbench:audit-table`) for Tianshu consoles. */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ReactElement } from 'react'

/** One audit log row rendered by `WorkbenchAuditTable`. */
export type IWorkbenchAuditEntry = {
  readonly id: string
  readonly actor?: string
  readonly action?: string
  readonly target?: string
  readonly at?: string
}

/** Props accepted by `WorkbenchAuditTable`. */
export type IWorkbenchAuditTableProps = IRootProps & {
  /** Audit log entries in display order. */
  readonly entries?: readonly IWorkbenchAuditEntry[]
  /** Callback fired when an audit entry row is inspected. */
  readonly onInspectEntry?: (detail: { readonly id: string }) => void
}

/** Renders an accessible table of tenant/project audit entries. */
export function WorkbenchAuditTable({
  entries = [],
  onInspectEntry,
  className,
  style,
  ...root
}: IWorkbenchAuditTableProps): ReactElement {
  return (
    <table
      {...root}
      className={className}
      style={{ width: '100%', borderCollapse: 'collapse', ...style }}
    >
      <thead>
        <tr>
          <th style={{ textAlign: 'left' }}>Time</th>
          <th style={{ textAlign: 'left' }}>Actor</th>
          <th style={{ textAlign: 'left' }}>Action</th>
          <th style={{ textAlign: 'left' }}>Target</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.id} onClick={() => onInspectEntry?.({ id: entry.id })}>
            <td>{entry.at ?? ''}</td>
            <td>{entry.actor ?? ''}</td>
            <td>{entry.action ?? ''}</td>
            <td>{entry.target ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default definePart({
  component: 'WorkbenchAuditTable',
  props: {
    entries: 'array'
  },
  events: ['inspectEntry']
})
