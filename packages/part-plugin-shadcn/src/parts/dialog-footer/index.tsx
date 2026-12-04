/**
 * Shadcn dialog footer part (`shadcn:dialog-footer`): lays out the parts metadata composes in the
 * footer of a dialog.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnDialogFooter`. */
type IShadcnDialogFooterProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnDialogFooter',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dialog', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '对话框底部', en: 'Dialog footer' },
    label: 'Dialog footer',
    description: { zh: '对话框底部布局', en: 'Dialog footer layout.' },
    examples: [{ className: 'gap-2', testId: 'shadcn-dialog-footer' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Lays out the parts metadata composes in the footer of a dialog. */
export function ShadcnDialogFooter(props: IShadcnDialogFooterProps) {
  return (
    <div
      data-slot="dialog-footer"
      className={`flex justify-end gap-2 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
