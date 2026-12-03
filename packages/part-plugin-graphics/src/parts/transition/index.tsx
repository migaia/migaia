/** One-shot route/panel dissolve or light slide transition under 200ms (`graphics:transition`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { TRANSITION_SPEC } from '../../materials-extra.ts'

/** Props accepted by `GraphicsTransition`. */
export type IGraphicsTransitionProps = {
  readonly trigger?: string | number
  readonly mode?: 'dissolve' | 'slide'
  readonly durationMs?: number
  readonly intensity?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  escape: { reason: 'animates a view transition on a canvas', kind: 'native-render' },
  examples: [
    {
      testId: 'graphics-transition',
      trigger: 1,
      mode: 'slide',
      durationMs: 180,
      intensity: 0.85,
      width: 320,
      height: 180,
      animate: true
    }
  ],
  library: 'graphics',
  component: 'GraphicsTransition',
  editor: {
    title: { zh: '过渡动效', en: 'Transition' },
    description: {
      zh: '面板与视图切换的溶解或滑入光效',
      en: 'Dissolve or slide panel transition effect'
    },
    category: { zh: '动效', en: 'Motion' }
  },
  props: {
    trigger: 'string',
    mode: {
      type: 'string',
      options: ['dissolve', 'slide'],
      optionLabels: {
        dissolve: { zh: '溶解', en: 'Dissolve' },
        slide: { zh: '滑入', en: 'Slide' }
      }
    },
    durationMs: 'number',
    intensity: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** One-shot token-bound route/panel transition effect capped under 200ms. */
export function GraphicsTransition(props: IGraphicsTransitionProps) {
  return (
    <MaterialSurface
      spec={TRANSITION_SPEC}
      params={{
        trigger: props.trigger,
        mode: props.mode,
        durationMs: props.durationMs,
        intensity: props.intensity,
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
