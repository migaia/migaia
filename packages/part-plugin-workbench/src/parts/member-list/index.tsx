/** Reusable tenant member roster part (`workbench:member-list`) for Tianshu consoles. */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ReactElement } from 'react'

/** One member record displayed in `WorkbenchMemberList`. */
export type IWorkbenchMemberItem = {
  readonly id: string
  readonly email?: string
  readonly displayName?: string
  readonly role?: string
}

/** Props accepted by `WorkbenchMemberList`. */
export type IWorkbenchMemberListProps = IRootProps & {
  /** Tenant members to display. */
  readonly members?: readonly IWorkbenchMemberItem[]
  /** Callback fired when a member removal is requested. */
  readonly onRemoveMember?: (detail: { readonly id: string }) => void
}

/** Renders a list of tenant members with roles and remove action buttons. */
export function WorkbenchMemberList({
  members = [],
  onRemoveMember,
  className,
  style,
  ...root
}: IWorkbenchMemberListProps): ReactElement {
  return (
    <ul
      {...root}
      className={className}
      style={{ listStyle: 'none', padding: 0, margin: 0, ...style }}
    >
      {members.map((member) => (
        <li
          key={member.id}
          style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 0' }}
        >
          <span>
            {member.displayName ?? member.email ?? member.id} ({member.role ?? 'member'})
          </span>
          <button type="button" onClick={() => onRemoveMember?.({ id: member.id })}>
            Remove
          </button>
        </li>
      ))}
    </ul>
  )
}

export default definePart({
  component: 'WorkbenchMemberList',
  props: {
    members: 'array'
  },
  events: ['removeMember']
})
