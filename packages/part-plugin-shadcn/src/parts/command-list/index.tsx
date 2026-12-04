/**
 * Shadcn command list part (`shadcn:command-list`): the scrolling list box of the enclosing
 * `shadcn:command`, holding `shadcn:command-item` and `shadcn:command-empty` children.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCommandList`. */
type IShadcnCommandListProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCommandList',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:command' }] },
    category: 'menu',
    title: { zh: '命令列表', en: 'Command list' },
    label: 'Command list',
    description: {
      zh: '命令面板里放命令项和空状态的列表',
      en: 'List box holding the command items and the empty state.'
    },
    examples: [{ className: 'max-h-80', testId: 'shadcn-command-list' }]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Scrolling list box of command items. */
export function ShadcnCommandList(props: IShadcnCommandListProps) {
  return (
    <div
      role="listbox"
      data-slot="command-list"
      className={`max-h-60 overflow-y-auto p-1 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
