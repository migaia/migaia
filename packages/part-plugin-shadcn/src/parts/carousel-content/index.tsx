/**
 * Shadcn carousel track part (`shadcn:carousel-content`): holds the `shadcn:carousel-item` slides
 * of the enclosing `shadcn:carousel`, usually composed through a template.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCarouselContent`. */
type IShadcnCarouselContentProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCarouselContent',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:carousel' }] },
    category: 'display',
    title: { zh: '轮播轨道', en: 'Carousel track' },
    label: 'Carousel track',
    description: { zh: '轮播图中放各页内容的区域', en: 'Area holding the carousel slides.' },
    examples: [{ className: 'min-h-32', testId: 'shadcn-carousel-content' }]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Full-width track holding the slides. */
export function ShadcnCarouselContent(props: IShadcnCarouselContentProps) {
  return (
    <div
      data-slot="carousel-content"
      className={`w-full min-h-24 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
