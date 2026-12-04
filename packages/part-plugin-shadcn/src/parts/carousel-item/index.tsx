/**
 * Shadcn carousel slide part (`shadcn:carousel-item`): slide `index` of the enclosing
 * `shadcn:carousel`, hidden unless it is the active slide.
 */
import { useContext, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CarouselScope } from '../../carousel-scope.ts'

/** Props accepted by `ShadcnCarouselItem`. */
type IShadcnCarouselItemProps = {
  readonly index?: number
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCarouselItem',
  container: true,
  props: { index: 'number', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:carousel' }] },
    category: 'display',
    title: { zh: '轮播页', en: 'Slide' },
    label: 'Slide',
    description: {
      zh: '轮播图中的一页，只有当前页显示',
      en: 'One slide; only the active slide is shown.'
    },
    examples: [{ index: 0, className: 'space-y-1', testId: 'shadcn-carousel-item' }]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Slide group, hidden while another slide is active. */
export function ShadcnCarouselItem(props: IShadcnCarouselItemProps) {
  /** Enclosing carousel. */
  const scope = useContext(CarouselScope)
  return (
    <div
      role="group"
      aria-roledescription="slide"
      data-slot="carousel-item"
      hidden={scope.index !== props.index}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
