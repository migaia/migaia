/**
 * Motion plugin stage container part (`motion:stage`): Lightweight box container suitable for
 * grouping animated children in motion showcases. A caption is a child node in metadata.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `MotionStage`. */
type IMotionStageProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'motion',
  component: 'MotionStage',
  container: true,
  escape: { reason: 'one container element the motion layer animates', kind: 'primitive' },
  examples: [{ testId: 'motion-stage', className: 'flex flex-col gap-2 p-3' }],
  editor: {
    title: { zh: '动效舞台', en: 'Motion Stage' },
    description: {
      zh: '用于承载和编排子组件动画效果的轻量容器',
      en: 'Lightweight stage container for grouping animated children'
    },
    category: 'motion',
    examples: [
      {
        className:
          'flex flex-col gap-2 rounded-lg border border-primary/40 bg-card/90 p-3 text-xs font-medium text-foreground shadow-sm'
      }
    ],
    preview: {
      children: [
        {
          tag: 'div',
          className:
            'flex items-center justify-between rounded-md border border-border bg-muted/60 px-2.5 py-1.5 text-[11px] text-muted-foreground',
          text: { zh: '进入动效 · 180ms', en: 'Enter motion · 180ms' }
        },
        {
          tag: 'div',
          className:
            'h-1.5 w-3/4 rounded-full bg-gradient-to-r from-primary/80 via-primary/40 to-transparent'
        }
      ],
      size: { width: 280, height: 110 }
    }
  },
  props: {
    className: 'string',
    testId: 'string'
  },
  events: []
})

/** Lightweight stage container rendering its animated child nodes. */
export function MotionStage(props: IMotionStageProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <div {...(props.attrs as object)} {...testAttr} style={props.style} className={props.className}>
      {props.children}
    </div>
  )
}
