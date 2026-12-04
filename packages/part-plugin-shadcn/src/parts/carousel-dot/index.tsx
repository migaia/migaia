/**
 * Shadcn carousel indicator part (`shadcn:carousel-dot`): a dot for slide `index` of the enclosing
 * `shadcn:carousel`, filled while that slide is active. Pressing it picks the slide.
 */
import { useContext } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CarouselScope } from '../../carousel-scope.ts'

/** Props accepted by `ShadcnCarouselDot`. */
type IShadcnCarouselDotProps = {
  readonly index?: number
  readonly ariaLabel?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCarouselDot',
  props: { index: 'number', ariaLabel: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:carousel' }] },
    category: 'display',
    title: { zh: '轮播指示点', en: 'Slide dot' },
    label: 'Slide dot',
    description: {
      zh: '代表某一页的小圆点，当前页高亮，点击切换到该页',
      en: 'Dot for one slide; filled while active, pressing it picks the slide.'
    },
    examples: [
      {
        index: 1,
        ariaLabel: { zh: '第 2 张', en: 'Slide 2' },
        className: 'size-2.5',
        testId: 'shadcn-carousel-dot'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Small round button marked current while its slide is active. */
export function ShadcnCarouselDot(props: IShadcnCarouselDotProps) {
  /** Enclosing carousel. */
  const scope = useContext(CarouselScope)
  return (
    <button
      type="button"
      data-slot="carousel-dot"
      aria-label={props.ariaLabel}
      aria-current={scope.index === props.index}
      className={`size-2 rounded-full bg-muted-foreground/30 transition-colors aria-[current=true]:bg-primary ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.go(props.index ?? 0)}
    />
  )
}
