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
  examples: [{ strength: 0.4, radius: 0.75, width: 320, height: 180 }],
  library: 'graphics',
  component: 'GraphicsVignette',
  editor: {
    title: { zh: '暗角滤镜', en: 'Vignette' },
    description: {
      zh: '突出中心内容的柔和边缘暗角遮罩',
      en: 'Soft edge vignette overlay framing center content'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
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
