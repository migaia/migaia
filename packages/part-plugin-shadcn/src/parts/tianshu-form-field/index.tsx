/**
 * Fine-grained Tianshu part (`shadcn:tianshu-form-field`): Form field enforcing visible label above
 * control with inline danger error message.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuFormField } from '../../tianshu/form-primitives.tsx'

/** Props accepted by `TianshuFormFieldPart`. */
type ITianshuFormFieldPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuFormFieldPart',
  container: true,
  props: { label: 'string', htmlFor: 'string', help: 'string', error: 'string', errorId: 'string' },
  events: [],
  editor: {
    examples: [{ label: 'Project name', hint: 'Lowercase kebab-case' }],
    category: 'layout',
    label: 'TianshuFormField',
    description:
      'Form field enforcing visible label above control with inline danger error message.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuFormField` to `pages/*.json`. */
export function TianshuFormFieldPart(props: ITianshuFormFieldPartProps) {
  const Component = TianshuFormField as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ label: '', ...(props as Record<string, unknown>) })}</>
}
