/** Dialog and popover soft edge darkening backdrop (`graphics:vignette`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { VIGNETTE_SPEC } from '../../materials-extra.ts'

/** Props accepted by `GraphicsVignette`. */
export type IGraphicsVignetteProps = {
  readonly strength?: number
  readonly radius?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [
    { testId: 'graphics-vignette', strength: 0.85, radius: 0.45, width: 320, height: 180 }
  ],
  library: 'graphics',
  component: 'GraphicsVignette',
  editor: {
    title: { zh: '暗角滤镜', en: 'Vignette' },
    description: {
      zh: '突出中心内容的柔和边缘暗角遮罩',
      en: 'Soft edge vignette overlay framing center content'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' },
    preview: {
      wrapper: 'div',
      wrapperClassName:
        'relative overflow-hidden rounded-lg bg-gradient-to-br from-amber-200/75 via-slate-300/70 to-indigo-300/75',
      size: { width: 320, height: 180 }
    }
  },
  props: {
    strength: 'number',
    radius: 'number',
    width: 'number',
    height: 'number',
    testId: 'string'
  }
})

/** Token-bound radial vignette scrim for dialogs and overlays. */
export function GraphicsVignette(props: IGraphicsVignetteProps) {
  return (
    <MaterialSurface
      spec={VIGNETTE_SPEC}
      params={{
        strength: props.strength,
        radius: props.radius,
        width: props.width,
        height: props.height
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
