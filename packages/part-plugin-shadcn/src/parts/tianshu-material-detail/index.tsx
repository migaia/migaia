/**
 * Fine-grained Tianshu part (`shadcn:tianshu-material-detail`): Material Management Center unit
 * detail panel.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuMaterialDetail } from '../../tianshu/material-detail.tsx'

type ITianshuMaterialDetailPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuMaterialDetailPart',
  container: true,
  props: {
    kindLabel: 'string',
    scopeLabel: 'string',
    title: 'string',
    address: 'string',
    location: 'string',
    description: 'string',
    contractLabel: 'string',
    contractRows: 'array',
    sourceLabel: 'string',
    source: 'string',
    relationsLabel: 'string',
    relations: 'array',
    actions: 'array'
  },
  events: ['selectRelation'],
  editor: {
    examples: [{ title: 'Hero Card', kindLabel: 'Component', scopeLabel: 'Project' }],
    category: 'data',
    label: 'TianshuMaterialDetail',
    description:
      'Material Management Center detail view with contract, source, relations, and actions.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuMaterialDetail` to `pages/*.json`. */
export function TianshuMaterialDetailPart(props: ITianshuMaterialDetailPartProps) {
  const Component = TianshuMaterialDetail as unknown as (
    input: Record<string, unknown>
  ) => ReactNode
  return (
    <>
      {Component({ kindLabel: '', title: '', address: '', ...(props as Record<string, unknown>) })}
    </>
  )
}
