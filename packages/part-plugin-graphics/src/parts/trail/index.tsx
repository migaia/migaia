/** Lit trajectory trail shader material with moving Agent and Human heads (`graphics:trail`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { TRAIL_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsTrail`. */
export type IGraphicsTrailProps = {
  readonly speed?: number
  readonly showHuman?: boolean
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [
    {
      testId: 'graphics-trail',
      speed: 0.4,
      showHuman: true,
      width: 320,
      height: 180,
      animate: false
    }
  ],
  library: 'graphics',
  component: 'GraphicsTrail',
  editor: {
    title: { zh: '轨迹动效', en: 'Trail' },
    description: {
      zh: '展示协作与活动路径的流动光轨',
      en: 'Flowing motion trail for activity paths'
    },
    category: { zh: '动效', en: 'Motion' }
  },
  props: {
    speed: 'number',
    showHuman: 'boolean',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** Lit token-coloured path with moving Agent and Human markers. */
export function GraphicsTrail(props: IGraphicsTrailProps) {
  return (
    <MaterialSurface
      spec={TRAIL_SPEC}
      params={{
        speed: props.speed,
        showHuman: props.showHuman,
        width: props.width,
        height: props.height,
        animate: props.animate
      }}
      width={props.width}
      height={props.height}
      testId={props.testId}
      className={props.className}
      style={props.style}
      attrs={props.attrs as Readonly<Record<string, unknown>> | undefined}
    />
  )
}
