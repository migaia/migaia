/** Reusable tenant member roster part (`studio:member-list`) for Tianshu consoles. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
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

/** Single member row rendered inside `WorkbenchMemberList`. */
function MemberListRow(props: {
  readonly member: IWorkbenchMemberItem
  readonly onRemoveMember?: (detail: { readonly id: string }) => void
}): ReactElement {
  return (
    <li style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 0' }}>
      <span>
        {props.member.displayName ?? props.member.email ?? props.member.id} (
        {props.member.role ?? 'member'})
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => props.onRemoveMember?.({ id: props.member.id })}
      >
        Remove
      </Button>
    </li>
  )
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
        <MemberListRow key={member.id} member={member} onRemoveMember={onRemoveMember} />
      ))}
    </ul>
  )
}

export default definePart({
  examples: [{ title: 'member-list' }],
  component: 'WorkbenchMemberList',
  props: {
    members: 'array'
  },
  events: ['removeMember']
})
