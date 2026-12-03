/**
 * Card region part (`layout:card-region`): a custom layout region rendered as a `<section>` with
 * the theme card surface of the shadcn Card (border, radius, shadow, card colours). A label makes
 * it a `region` landmark. It renders no script, no state and no inline style.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { joinClasses, REGION_CELL_CLASS } from '../../classes.ts'

/** Theme card surface classes, the same tokens as the shadcn Card. */
const CARD_SURFACE_CLASS = 'rounded-xl border bg-card text-card-foreground shadow-sm'

/** Props accepted by `LayoutCardRegion`. */
export type ILayoutCardRegionProps = {
  readonly 'aria-label'?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  examples: [{ className: 'p-4' }],
  escape: { reason: 'one container element the generated grid places', kind: 'primitive' },
  library: 'layout',
  component: 'LayoutCardRegion',
  container: true,
  editor: {
    title: { zh: '卡片区块', en: 'Card region' },
    description: { zh: '带卡片外观的布局区块', en: 'Layout region with a card surface' },
    category: { zh: '布局', en: 'Layout' },
    preview: { placeholder: { zh: '卡片区块', en: 'Card region' } }
  },
  props: { className: 'string' },
  events: []
})

/** Card-surfaced layout region; the label comes from `aria-label` or the node aria layer. */
export function LayoutCardRegion(props: ILayoutCardRegionProps) {
  return (
    <section
      {...(props.attrs as object)}
      aria-label={props['aria-label'] ?? (props.attrs?.['aria-label'] as string | undefined)}
      className={joinClasses(`${CARD_SURFACE_CLASS} ${REGION_CELL_CLASS}`, props.className)}
    >
      {props.children}
    </section>
  )
}
