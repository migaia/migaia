/**
 * Fine-grained Tianshu part (`shadcn:tianshu-rail-tree`): Fixed 248px pivot rail with brand row,
 * tenant switcher card, and workspace tree.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuRailTree } from '../../tianshu/rail-tree.tsx'

/** Props accepted by `TianshuRailTreePart`. */
type ITianshuRailTreePartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuRailTreePart',
  props: {
    brandTitle: 'string',
    tenantName: 'string',
    tenantMeta: 'string',
    tenantAvatar: 'string',
    tenantMenuOpen: 'boolean',
    sectionLabel: 'string',
    workspaces: 'array',
    ariaLabel: 'string'
  },
  events: ['tenantClick'],
  editor: {
    examples: [
      { brandTitle: 'Tianshu', tenantName: 'Acme', sectionLabel: 'Workspaces', workspaces: [] }
    ],
    category: 'layout',
    label: 'TianshuRailTree',
    description: 'Fixed 248px pivot rail with brand row, tenant switcher card, and workspace tree.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuRailTree` to `pages/*.json`. */
export function TianshuRailTreePart(props: ITianshuRailTreePartProps) {
  const Component = TianshuRailTree as unknown as (input: Record<string, unknown>) => ReactNode
  return (
    <>
      {Component({
        tenantName: '',
        sectionLabel: '',
        workspaces: [],
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
