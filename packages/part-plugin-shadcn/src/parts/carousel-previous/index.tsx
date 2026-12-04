/**
 * Shadcn carousel step part (`shadcn:carousel-previous`): steps the enclosing `shadcn:carousel` one
 * slide back, wrapping when it loops and disabled at the end otherwise.
 */
import { useContext } from 'react'
import { ChevronLeft } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CarouselScope, carouselStepTarget } from '../../carousel-scope.ts'

/** Props accepted by `ShadcnCarouselPrevious`. */
type IShadcnCarouselPreviousProps = {
  readonly ariaLabel?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCarouselPrevious',
  props: { ariaLabel: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:carousel' }] },
    category: 'display',
    title: { zh: '上一张', en: 'Previous slide' },
    label: 'Previous slide',
    description: {
      zh: '切换到上一张，不循环时在第一张禁用',
      en: 'Steps to the slide before; disabled on the first slide unless the carousel loops.'
    },
    examples: [
      {
        ariaLabel: { zh: '上一张', en: 'Previous slide' },
        className: 'size-8',
        testId: 'shadcn-carousel-previous'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Round arrow button picking the slide one step away. */
export function ShadcnCarouselPrevious(props: IShadcnCarouselPreviousProps) {
  /** Enclosing carousel. */
  const scope = useContext(CarouselScope)
  /** Slide this step picks, or `-1` past the end of a carousel that does not loop. */
  const target = carouselStepTarget(scope, -1)
  return (
    <button
      type="button"
      data-slot="carousel-previous"
      aria-label={props.ariaLabel}
      disabled={target < 0}
      className={`inline-flex size-7 items-center justify-center rounded-full border hover:bg-accent disabled:opacity-40 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.go(target)}
    >
      <ChevronLeft aria-hidden className="size-4" />
    </button>
  )
}
