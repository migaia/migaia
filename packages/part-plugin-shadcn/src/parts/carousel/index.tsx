/**
 * Shared shadcn Carousel part (`shadcn:carousel`) stepping across slide items with prev/next
 * controls.
 */
import { useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { readDelegatedAttr, testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Normalized slide entry for `ShadcnCarousel`. */
type ICarouselSlide = {
  readonly id: string
  readonly title: string
  readonly description?: string
  readonly image?: string
}

/** Props accepted by `ShadcnCarousel`. */
type IShadcnCarouselProps = {
  readonly items?: readonly (string | Partial<ICarouselSlide>)[]
  readonly activeIndex?: number
  readonly orientation?: 'horizontal' | 'vertical'
  readonly loop?: boolean
  readonly showControls?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (index: number) => void
} & IRootProps

/** Normalizes raw slide entries in one O(n) pass. */
function normalizeSlides(raw: IShadcnCarouselProps['items']): readonly ICarouselSlide[] {
  /** Normalized slides list. */
  const out: ICarouselSlide[] = []
  if (!raw) return out
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i]
    if (typeof entry === 'string') out.push({ id: String(i), title: entry })
    else if (entry && typeof entry === 'object') {
      out.push({
        id: entry.id ?? String(i),
        title: entry.title ?? `Slide ${i + 1}`,
        description: entry.description,
        image: entry.image
      })
    }
  }
  return out
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCarousel',
  container: true,
  props: {
    items: 'array',
    activeIndex: 'number',
    orientation: { type: 'string', options: ['horizontal', 'vertical'] },
    loop: 'boolean',
    showControls: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'number' } },
  editor: {
    category: 'display',
    title: { zh: '轮播图', en: 'Carousel' },
    label: 'Carousel',
    description: {
      zh: '支持左右切换的多项内容轮播组件',
      en: 'Accessible slide carousel with previous/next controls and slide indicators.'
    },
    examples: [
      {
        items: [
          { zh: '幻灯片 1', en: 'Slide 1' },
          { zh: '幻灯片 2', en: 'Slide 2' }
        ],
        loop: true
      },
      { activeIndex: 1, orientation: 'horizontal', showControls: true, testId: 'shadcn-carousel' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Carousel displaying slides with optional navigation arrows and dot indicators. */
export function ShadcnCarousel(props: IShadcnCarouselProps) {
  /** Normalized slide definitions. */
  const slides = normalizeSlides(props.items)
  /** Uncontrolled active slide index fallback when `activeIndex` is omitted. */
  const [internalIdx, setInternalIdx] = useState(0)
  /** Clamped current slide index. */
  const rawIdx = props.activeIndex ?? internalIdx
  /** Active slide index bounded within slide count. */
  const idx = slides.length === 0 ? 0 : Math.max(0, Math.min(slides.length - 1, rawIdx))
  /** Active slide record, if any. */
  const current = slides[idx]
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  /** Whether navigation buttons are displayed. */
  const showControls = props.showControls !== false && slides.length > 1
  return (
    <div
      role="region"
      aria-roledescription="carousel"
      data-slot="carousel"
      data-orientation={props.orientation ?? 'horizontal'}
      className={`relative rounded-lg border bg-card p-4 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
      onClick={(e) => {
        /** Delegated target slide index from indicator dot. */
        const raw = readDelegatedAttr(e.target, 'slide-idx')
        if (raw === undefined) return
        const next = Number(raw)
        if (Number.isFinite(next)) {
          setInternalIdx(next)
          props.onChange?.(next)
        }
      }}
    >
      {current ? (
        <div className="min-h-24 space-y-1">
          {current.image ? (
            <img
              src={current.image}
              alt={current.title}
              className="mb-2 h-36 w-full rounded-md object-cover"
            />
          ) : null}
          <div className="text-sm font-medium">{current.title}</div>
          {current.description ? (
            <p className="text-xs text-muted-foreground">{current.description}</p>
          ) : null}
        </div>
      ) : null}
      {props.children}
      {showControls ? (
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Previous slide"
            disabled={!props.loop && idx === 0}
            onClick={() => {
              const next = idx === 0 ? (props.loop ? slides.length - 1 : 0) : idx - 1
              setInternalIdx(next)
              props.onChange?.(next)
            }}
            className="inline-flex size-7 items-center justify-center rounded-full border hover:bg-accent disabled:opacity-40"
          >
            <ChevronLeft className="size-4" />
          </button>
          <div className="flex items-center gap-1.5">
            {slides.map((s, sIdx) => (
              <button
                key={s.id}
                type="button"
                data-slide-idx={sIdx}
                aria-label={`Slide ${sIdx + 1}`}
                aria-current={sIdx === idx}
                className={`size-2 rounded-full transition-colors ${sIdx === idx ? 'bg-primary' : 'bg-muted-foreground/30'}`}
              />
            ))}
          </div>
          <button
            type="button"
            aria-label="Next slide"
            disabled={!props.loop && idx === slides.length - 1}
            onClick={() => {
              const next = idx === slides.length - 1 ? (props.loop ? 0 : idx) : idx + 1
              setInternalIdx(next)
              props.onChange?.(next)
            }}
            className="inline-flex size-7 items-center justify-center rounded-full border hover:bg-accent disabled:opacity-40"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      ) : null}
    </div>
  )
}
