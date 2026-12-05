import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Free-layout storefront & warehouse floor canvas: children snap to the editor grid. */
export default definePart({
  component: 'FloorCanvas',
  escape: {
    reason: 'a free-layout board; the generated code places each child at its x and y',
    kind: 'primitive'
  },
  props: { title: 'string' },
  container: true,
  layout: 'free',
  editor: {
    title: { zh: '门店布局画布', en: 'Store Layout Canvas' },
    description: {
      zh: '支持自由坐标定位的门店与履约分区画布',
      en: 'Free-placement canvas for storefront and fulfillment zones'
    },
    category: { zh: '布局', en: 'Layout' },
    examples: [{ title: { zh: '门店平面图', en: 'Floor Plan' } }]
  }
})

/** Dashed storefront floor board; generated code places each child at its x/y coordinates. */
export function FloorCanvas(props: { title?: string; children?: ReactNode } & IRootProps) {
  return (
    <div
      {...props.attrs}
      style={props.style}
      className="relative min-h-[220px] rounded-xl border border-dashed border-border bg-muted/40 p-3"
    >
      <span hidden={!props.title} className="text-xs font-medium text-muted-foreground">
        {props.title}
      </span>
      {props.children}
    </div>
  )
}
