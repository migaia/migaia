/**
 * Fine-grained Tianshu part (`shadcn:tianshu-segmented-control`): Unified 6px-radius segmented
 * toggle control.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuSegmentedControl } from '../../tianshu/segmented-control.tsx'

/** Props accepted by `TianshuSegmentedControlPart`. */
type ITianshuSegmentedControlPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuSegmentedControlPart',
  props: { items: 'array', value: 'string', ariaLabel: 'string' },
  events: ['change'],
  editor: {
    examples: [{ value: 'select', items: [{ id: 'select', label: 'Select' }] }],
    category: 'layout',
    label: 'TianshuSegmentedControl',
    description: 'Unified 6px-radius segmented toggle control.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuSegmentedControl` to `pages/*.json`. */
export function TianshuSegmentedControlPart(props: ITianshuSegmentedControlPartProps) {
  const Component = TianshuSegmentedControl as unknown as (
    input: Record<string, unknown>
  ) => ReactNode
  return (
    <>
      {Component({
        items: [],
        value: '',
        onChange: () => {},
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
