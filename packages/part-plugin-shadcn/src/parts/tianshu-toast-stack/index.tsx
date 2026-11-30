/**
 * Fine-grained Tianshu part (`shadcn:tianshu-toast-stack`): Bottom-right floating transient toast
 * stack with auto-dismiss and zero layout shift.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuToastStack } from '../../tianshu/toast.tsx'

/** Props accepted by `TianshuToastStackPart`. */
type ITianshuToastStackPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuToastStackPart',
  props: { items: 'array', dismissLabel: 'string', ariaLabel: 'string' },
  events: ['dismiss'],
  editor: {
    examples: [{ items: [] }],
    category: 'layout',
    label: 'TianshuToastStack',
    description:
      'Bottom-right floating transient toast stack with auto-dismiss and zero layout shift.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuToastStack` to `pages/*.json`. */
export function TianshuToastStackPart(props: ITianshuToastStackPartProps) {
  const Component = TianshuToastStack as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ items: [], onDismiss: () => {}, ...(props as Record<string, unknown>) })}</>
}
