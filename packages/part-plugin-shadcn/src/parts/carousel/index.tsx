/**
 * Shadcn carousel part (`shadcn:carousel`): a slide region showing one slide at a time. Metadata
 * composes a `shadcn:carousel-content` of `shadcn:carousel-item` slides plus previous, next and dot
 * controls. `activeIndex` picks the slide; a control reports the slide it picks on `change`, which
 * metadata writes back to the store `activeIndex` is bound to.
 */
import { useMemo, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CarouselScope, type ICarouselScope } from '../../carousel-scope.ts'

/** Props accepted by `ShadcnCarousel`. */
type IShadcnCarouselProps = {
  readonly activeIndex?: number
  readonly count?: number
  readonly loop?: boolean
  readonly orientation?: 'horizontal' | 'vertical'
  readonly ariaLabel?: string
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (index: number) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCarousel',
  container: true,
  props: {
    activeIndex: 'number',
    count: 'number',
    loop: 'boolean',
    orientation: { type: 'string', options: ['horizontal', 'vertical'] },
    ariaLabel: 'string',
    className: 'string',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'number' } },
  editor: {
    category: 'display',
    title: { zh: '轮播图', en: 'Carousel' },
    label: 'Carousel',
    description: {
      zh: '一次显示一页的轮播区域，切换时上报新的页序号',
      en: 'Slide region showing one slide; a control reports the picked slide index on change.'
    },
    examples: [
      {
        activeIndex: 0,
        count: 3,
        loop: true,
        orientation: 'horizontal',
        ariaLabel: { zh: '精选商品', en: 'Featured products' },
        className: 'max-w-md',
        testId: 'shadcn-carousel'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Reports `index` through `props.onChange` unless it is already the active slide. */
function pickSlide(props: IShadcnCarouselProps, index: number): void {
  if (index === (props.activeIndex ?? 0)) return
  props.onChange?.(index)
}

/** Slide region sharing the active slide and step rules with its composed children. */
export function ShadcnCarousel(props: IShadcnCarouselProps) {
  /** Scope for children; rebuilt when the slide, count, wrap flag or listener changes. */
  const scope = useMemo<ICarouselScope>(
    () => ({
      index: props.activeIndex ?? 0,
      count: props.count ?? 0,
      loop: props.loop === true,
      go: (index) => pickSlide(props, index)
    }),
    [props.activeIndex, props.count, props.loop, props.onChange]
  )
  return (
    <CarouselScope.Provider value={scope}>
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label={props.ariaLabel}
        data-slot="carousel"
        data-orientation={props.orientation ?? 'horizontal'}
        className={`relative flex flex-wrap items-center gap-2 rounded-lg border bg-card p-4 ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </div>
    </CarouselScope.Provider>
  )
}
