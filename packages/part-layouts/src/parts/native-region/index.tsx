/**
 * Native region part (`layout:native-region`): a custom layout region rendered as a plain
 * `<section>` carrying only the classes it is given. A label makes it a `region` landmark. It
 * renders no script, no state and no inline style.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { joinClasses, REGION_CELL_CLASS } from '../../classes.ts'

/** Props accepted by `LayoutNativeRegion`. */
export type ILayoutNativeRegionProps = {
  readonly 'aria-label'?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  examples: [{ className: 'p-4' }],
  escape: { reason: 'one container element the generated grid places', kind: 'primitive' },
  library: 'layout',
  component: 'LayoutNativeRegion',
  container: true,
  editor: {
    title: { zh: '原生区块', en: 'Native region' },
    description: { zh: '没有外观的原生区块', en: 'Plain section region without a surface' },
    category: { zh: '布局', en: 'Layout' },
    preview: { placeholder: { zh: '原生区块', en: 'Native region' } }
  },
  props: { className: 'string' },
  events: []
})

/** Plain section layout region; the label comes from `aria-label` or the node aria layer. */
export function LayoutNativeRegion(props: ILayoutNativeRegionProps) {
  return (
    <section
      {...(props.attrs as object)}
      aria-label={props['aria-label'] ?? (props.attrs?.['aria-label'] as string | undefined)}
      className={joinClasses(REGION_CELL_CLASS, props.className)}
    >
      {props.children}
    </section>
  )
}
