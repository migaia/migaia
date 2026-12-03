/** One-shot expanding ring pulse material for "changed here" highlights (`graphics:pulse`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { PULSE_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsPulse`. */
export type IGraphicsPulseProps = {
  readonly trigger?: string | number
  readonly x?: number
  readonly y?: number
  readonly durationMs?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [
    {
      testId: 'graphics-pulse',
      trigger: 1,
      x: 0.5,
      y: 0.5,
      durationMs: 420,
      width: 320,
      height: 180,
      animate: false
    }
  ],
  library: 'graphics',
  component: 'GraphicsPulse',
  editor: {
    title: { zh: '脉冲动效', en: 'Pulse' },
    description: {
      zh: '状态变更触发的单次扩散脉冲环',
      en: 'One-shot expanding pulse ring on change'
    },
    category: { zh: '动效', en: 'Motion' }
  },
  props: {
    trigger: 'string',
    x: 'number',
    y: 'number',
    durationMs: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** One-shot accent ring pulse signalling agent edits or live preview updates. */
export function GraphicsPulse(props: IGraphicsPulseProps) {
  return (
    <MaterialSurface
      spec={PULSE_SPEC}
      params={{
        trigger: props.trigger,
        x: props.x,
        y: props.y,
        durationMs: props.durationMs,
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
