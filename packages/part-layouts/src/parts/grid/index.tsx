/**
 * Custom layout grid container part (`layout:grid`): a plain `<div>` whose CSS grid comes entirely
 * from static utility classes the generator derives from the node `layout` layer. It renders no
 * script, no state and no inline style.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `LayoutGrid`. */
export type ILayoutGridProps = {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  examples: [{ className: 'p-4' }],
  escape: { reason: 'one container element the generated grid places', kind: 'primitive' },
  library: 'layout',
  component: 'LayoutGrid',
  container: true,
  editor: {
    title: { zh: '网格布局', en: 'Layout grid' },
    description: {
      zh: '按网格摆放区块的自定义布局容器',
      en: 'Custom layout container that places regions on a grid'
    },
    category: { zh: '布局', en: 'Layout' },
    preview: { placeholder: { zh: '网格', en: 'Grid' } }
  },
  props: { className: 'string' },
  events: []
})

/** Static grid container; placement and gaps are the classes passed in `className`. */
export function LayoutGrid(props: ILayoutGridProps) {
  return (
    <div {...(props.attrs as object)} className={props.className}>
      {props.children}
    </div>
  )
}
