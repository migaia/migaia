/**
 * Fine-grained Tianshu part (`shadcn:tianshu-data-table`): Normative 52px-row data table with
 * loading skeleton and empty state support.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuDataTable } from '../../tianshu/data-table.tsx'

/** Props accepted by `TianshuDataTablePart`. */
type ITianshuDataTablePartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuDataTablePart',
  container: true,
  props: {
    columns: 'array',
    rows: 'array',
    loading: 'boolean',
    skeletonRows: 'number',
    loadingAriaLabel: 'string'
  },
  events: ['rowClick'],
  editor: {
    examples: [
      {
        columns: [{ key: 'name', label: 'Name' }],
        rows: [{ id: '1', name: 'Order #1024' }],
        loading: false
      }
    ],
    category: 'layout',
    label: 'TianshuDataTable',
    description: 'Normative 52px-row data table with loading skeleton and empty state support.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuDataTable` to `pages/*.json`. */
export function TianshuDataTablePart(props: ITianshuDataTablePartProps) {
  const Component = TianshuDataTable as unknown as (input: Record<string, unknown>) => ReactNode
  return (
    <>
      {Component({
        columns: [],
        rows: [],
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
