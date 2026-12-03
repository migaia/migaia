/** 3D volumetric orbital astrolabe & luminous comet-trail backdrop (`graphics:orbital-field`). */
import { useEffect, useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  OrbitalFieldController,
  type IOrbitalFieldOptions
} from '../../engines/orbital-field/controller.ts'

/** Props accepted by `GraphicsOrbitalField`. */
export type IGraphicsOrbitalFieldProps = IOrbitalFieldOptions & {
  readonly width?: number
  readonly height?: number
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'animates an orbital particle field on a canvas', kind: 'native-render' },
  library: 'graphics',
  component: 'GraphicsOrbitalField',
  props: {
    starCount: 'number',
    orbitCount: 'number',
    speed: 'number',
    parallax: 'number',
    focusOffsetX: 'number',
    focusOffsetY: 'number',
    pointerX: 'number',
    pointerY: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  },
  description:
    'Immersive 3D inclined celestial orbits, volumetric nebula glow, twinkling stars, and luminous comet trails.',
  examples: [
    {
      testId: 'graphics-orbital-field',
      starCount: 160,
      orbitCount: 4,
      speed: 0.4,
      width: 320,
      height: 180,
      animate: true
    },
    { parallax: 0.3, focusOffsetX: 0.1, focusOffsetY: -0.05, pointerX: 0.5, pointerY: 0.5 }
  ],
  editor: {
    title: { zh: '轨道星场', en: 'Orbital Field' },
    description: {
      zh: '三维倾斜轨道、星点与微光星云背景',
      en: '3D inclined orbits, stars, and nebula glow backdrop'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' },
    examples: [
      { starCount: 160, orbitCount: 4, speed: 0.4, width: 320, height: 180, animate: true }
    ]
  }
})

/** Immersive 3D orbital astrolabe backdrop bound to theme tokens. */
export function GraphicsOrbitalField(props: IGraphicsOrbitalFieldProps) {
  /** Mounted canvas reference. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Active controller reference for option updates. */
  const controllerRef = useRef<OrbitalFieldController | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const controller = new OrbitalFieldController(canvas, {
      starCount: props.starCount,
      orbitCount: props.orbitCount,
      speed: props.speed,
      parallax: props.parallax,
      focusOffsetX: props.focusOffsetX,
      focusOffsetY: props.focusOffsetY,
      animate: props.animate
    })
    controllerRef.current = controller
    return () => {
      controller.dispose()
      controllerRef.current = null
    }
  }, [props.starCount, props.orbitCount])

  useEffect(() => {
    controllerRef.current?.updateOptions({
      speed: props.speed,
      parallax: props.parallax,
      focusOffsetX: props.focusOffsetX,
      focusOffsetY: props.focusOffsetY,
      pointerX: props.pointerX,
      pointerY: props.pointerY,
      animate: props.animate
    })
  }, [
    props.speed,
    props.parallax,
    props.focusOffsetX,
    props.focusOffsetY,
    props.pointerX,
    props.pointerY,
    props.animate
  ])

  /** Resolved CSS dimensions filling container when explicit pixels are omitted. */
  const style = {
    display: 'block',
    width: props.width !== undefined ? `${props.width}px` : '100%',
    height: props.height !== undefined ? `${props.height}px` : '100%',
    ...props.style
  }

  return (
    <canvas
      ref={canvasRef}
      data-testid={props.testId}
      className={props.className}
      style={style}
      {...(props.attrs as Record<string, unknown> | undefined)}
    />
  )
}
