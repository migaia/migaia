/**
 * Shadcn dialog header part (`shadcn:dialog-header`): lays out the parts metadata composes in the
 * header of a dialog.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnDialogHeader`. */
type IShadcnDialogHeaderProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnDialogHeader',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dialog', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '对话框头部', en: 'Dialog header' },
    label: 'Dialog header',
    description: { zh: '对话框头部布局', en: 'Dialog header layout.' },
    examples: [{ className: 'gap-2', testId: 'shadcn-dialog-header' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Lays out the parts metadata composes in the header of a dialog. */
export function ShadcnDialogHeader(props: IShadcnDialogHeaderProps) {
  return (
    <div
      data-slot="dialog-header"
      className={`flex flex-col gap-1.5 text-left ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
