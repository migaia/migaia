/** Dialog and popover frosted surface tint backdrop (`graphics:backdrop-blur`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { BACKDROP_BLUR_SPEC } from '../../materials-extra.ts'

/** Props accepted by `GraphicsBackdropBlur`. */
export type IGraphicsBackdropBlurProps = {
  readonly strength?: number
  readonly tint?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  examples: [{ strength: 12, tint: 'rgba(15,23,42,0.4)', width: 320, height: 180 }],
  library: 'graphics',
  component: 'GraphicsBackdropBlur',
  editor: {
    title: { zh: '背景模糊', en: 'Backdrop Blur' },
    description: {
      zh: '弹窗与浮层的毛玻璃背景遮罩',
      en: 'Frosted glass blur backdrop for overlays'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    strength: 'number',
    tint: 'number',
    width: 'number',
    height: 'number',
    testId: 'string'
  }
})

/** Token-bound frosted backdrop layer for dialogs and floating popovers. */
export function GraphicsBackdropBlur(props: IGraphicsBackdropBlurProps) {
  return (
    <MaterialSurface
      spec={BACKDROP_BLUR_SPEC}
      params={{
        strength: props.strength,
        tint: props.tint,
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
