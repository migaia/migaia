/**
 * Motion plugin stage container part (`motion:stage`): Lightweight box container suitable for
 * grouping animated children in motion showcases.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `MotionStage`. */
type IMotionStageProps = {
  readonly label?: string
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'motion',
  component: 'MotionStage',
  container: true,
  props: {
    label: 'string',
    className: 'string',
    testId: 'string'
  },
  events: []
})

/** Lightweight stage container rendering an optional label and animated child nodes. */
export function MotionStage(props: IMotionStageProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <div {...(props.attrs as object)} {...testAttr} style={props.style} className={props.className}>
      {props.label ? <div data-motion-stage-label="">{props.label}</div> : null}
      {props.children}
    </div>
  )
}
