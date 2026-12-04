/**
 * Shadcn carousel step part (`shadcn:carousel-next`): steps the enclosing `shadcn:carousel` one
 * slide forward, wrapping when it loops and disabled at the end otherwise.
 */
import { useContext } from 'react'
import { ChevronRight } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CarouselScope, carouselStepTarget } from '../../carousel-scope.ts'

/** Props accepted by `ShadcnCarouselNext`. */
type IShadcnCarouselNextProps = {
  readonly ariaLabel?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCarouselNext',
  props: { ariaLabel: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:carousel' }] },
    category: 'display',
    title: { zh: '下一张', en: 'Next slide' },
    label: 'Next slide',
    description: {
      zh: '切换到下一张，不循环时在最后一张禁用',
      en: 'Steps to the slide after; disabled on the last slide unless the carousel loops.'
    },
    examples: [
      {
        ariaLabel: { zh: '下一张', en: 'Next slide' },
        className: 'size-8',
        testId: 'shadcn-carousel-next'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Round arrow button picking the slide one step away. */
export function ShadcnCarouselNext(props: IShadcnCarouselNextProps) {
  /** Enclosing carousel. */
  const scope = useContext(CarouselScope)
  /** Slide this step picks, or `-1` past the end of a carousel that does not loop. */
  const target = carouselStepTarget(scope, 1)
  return (
    <button
      type="button"
      data-slot="carousel-next"
      aria-label={props.ariaLabel}
      disabled={target < 0}
      className={`inline-flex size-7 items-center justify-center rounded-full border hover:bg-accent disabled:opacity-40 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.go(target)}
    >
      <ChevronRight aria-hidden className="size-4" />
    </button>
  )
}
