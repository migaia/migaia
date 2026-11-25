/** Reusable scope & command bar part (`workbench:command-bar`) for Tianshu consoles. */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ReactElement } from 'react'

/** Command descriptor rendered in the workbench command bar. */
export type IWorkbenchCommandItem = {
  readonly id: string
  readonly label: string
}

/** Props accepted by `WorkbenchCommandBar`. */
export type IWorkbenchCommandBarProps = IRootProps & {
  /** Active tenant slug. */
  readonly tenant?: string
  /** Active workspace slug. */
  readonly workspace?: string
  /** Active project slug. */
  readonly project?: string
  /** Action buttons exposed in the command bar. */
  readonly commands?: readonly IWorkbenchCommandItem[]
  /** Callback fired when a command button is clicked. */
  readonly onRunCommand?: (detail: { readonly id: string }) => void
}

/** Renders active tenant/workspace/project breadcrumbs alongside quick command actions. */
export function WorkbenchCommandBar({
  tenant = '',
  workspace = '',
  project = '',
  commands = [],
  onRunCommand,
  className,
  style,
  ...root
}: IWorkbenchCommandBarProps): ReactElement {
  return (
    <header
      {...root}
      className={className}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '8px 12px',
        borderBottom: '1px solid #e2e8f0',
        ...style
      }}
    >
      <div style={{ display: 'flex', gap: 8, fontSize: 13 }}>
        {tenant ? <span>tenant:{tenant}</span> : null}
        {workspace ? <span>workspace:{workspace}</span> : null}
        {project ? <span>project:{project}</span> : null}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {commands.map((cmd) => (
          <button key={cmd.id} type="button" onClick={() => onRunCommand?.({ id: cmd.id })}>
            {cmd.label}
          </button>
        ))}
      </div>
    </header>
  )
}

export default definePart({
  component: 'WorkbenchCommandBar',
  props: {
    tenant: 'string',
    workspace: 'string',
    project: 'string',
    commands: 'array'
  },
  events: ['runCommand']
})
