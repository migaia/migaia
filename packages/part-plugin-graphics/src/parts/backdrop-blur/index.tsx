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
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [
    {
      testId: 'graphics-backdrop-blur',
      strength: 0.52,
      tint: 0.65,
      width: 280,
      height: 120,
      className: 'rounded-lg border border-white/25 backdrop-blur-md shadow-lg'
    }
  ],
  library: 'graphics',
  component: 'GraphicsBackdropBlur',
  editor: {
    title: { zh: '背景模糊', en: 'Backdrop Blur' },
    description: {
      zh: '弹窗与浮层的毛玻璃背景遮罩',
      en: 'Frosted glass blur backdrop for overlays'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' },
    preview: {
      wrapper: 'div',
      wrapperClassName:
        'relative flex items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-amber-500/60 via-indigo-500/55 to-cyan-500/60 p-4',
      size: { width: 320, height: 160 }
    }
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
