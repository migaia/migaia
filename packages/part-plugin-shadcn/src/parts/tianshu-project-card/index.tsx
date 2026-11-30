/**
 * Fine-grained Tianshu part (`shadcn:tianshu-project-card`): Project summary card with avatar,
 * slug, status tag, environment rows, and footer.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuProjectCard } from '../../tianshu/cards.tsx'

/** Props accepted by `TianshuProjectCardPart`. */
type ITianshuProjectCardPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuProjectCardPart',
  props: {
    avatar: 'string',
    title: 'string',
    slug: 'string',
    statusLabel: 'string',
    statusTone: 'string',
    rows: 'array',
    footerLeft: 'string',
    footerRight: 'string'
  },
  events: ['click'],
  editor: {
    examples: [{ title: 'Shop Admin', slug: 'shop-admin' }],
    category: 'layout',
    label: 'TianshuProjectCard',
    description: 'Project summary card with avatar, slug, status tag, environment rows, and footer.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuProjectCard` to `pages/*.json`. */
export function TianshuProjectCardPart(props: ITianshuProjectCardPartProps) {
  const Component = TianshuProjectCard as unknown as (input: Record<string, unknown>) => ReactNode
  return (
    <>
      {Component({
        title: '',
        slug: '',
        statusLabel: '',
        rows: [],
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
