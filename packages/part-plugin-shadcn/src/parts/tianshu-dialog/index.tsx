/**
 * Fine-grained Tianshu part (`shadcn:tianshu-dialog`): 560px modal dialog with 20px body field gap,
 * Escape dismiss, and hairline footer.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuDialog } from '../../tianshu/dialog-frame.tsx'

/** Props accepted by `TianshuDialogPart`. */
type ITianshuDialogPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuDialogPart',
  container: true,
  props: { open: 'boolean', title: 'string', description: 'string', closeOnScrim: 'boolean' },
  events: ['close'],
  editor: {
    examples: [{ title: 'Confirm action', open: false }],
    category: 'layout',
    label: 'TianshuDialog',
    description: '560px modal dialog with 20px body field gap, Escape dismiss, and hairline footer.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuDialog` to `pages/*.json`. */
export function TianshuDialogPart(props: ITianshuDialogPartProps) {
  const Component = TianshuDialog as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ title: '', ...(props as Record<string, unknown>) })}</>
}
