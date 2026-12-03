/**
 * Graph map control part (`graphics:graph-control`): one button inside a `graphics:graph-map-3d`
 * that zooms its camera or resets the view. Metadata gives the accessible label and the visible
 * glyph, and places the buttons.
 */
import { useContext } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphMap3dContext } from '../../engines/graph-map-3d/chrome.ts'
import type { GraphMap3dController } from '../../engines/graph-map-3d/controller.ts'

/**
 * Camera actions a control runs: `zoom-in` and `zoom-out` move the camera by `ZOOM_STEP`, `reset`
 * returns it to the default view.
 */
export const GraphControlAction = {
  'zoom-in': 'zoom-in',
  'zoom-out': 'zoom-out',
  reset: 'reset'
} as const

export type GraphControlAction = keyof typeof GraphControlAction

/** Camera distance change per zoom click; a negative change moves the camera closer. */
const ZOOM_STEP = 32

/** Props accepted by `GraphicsGraphControl`. */
export type IGraphicsGraphControlProps = {
  readonly action?: GraphControlAction
  /** Accessible name and tooltip of the button. */
  readonly label?: string
  /** Visible content; the label shows when it is absent. */
  readonly glyph?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one button bound to the camera of its graph map', kind: 'primitive' },
  examples: [
    {
      action: 'zoom-in',
      label: { zh: '放大', en: 'Zoom in' },
      glyph: '+',
      className: 'px-2 text-xs',
      testId: 'graph-zoom-in'
    }
  ],
  library: 'graphics',
  component: 'GraphicsGraphControl',
  editor: {
    title: { zh: '图谱控制', en: 'Graph control' },
    description: {
      zh: '放大、缩小或重置三维图谱视角的按钮',
      en: 'Button that zooms or resets the 3D graph camera'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    action: { type: 'string', options: ['zoom-in', 'zoom-out', 'reset'] },
    label: 'string',
    glyph: 'string',
    className: 'string',
    testId: 'string'
  },
  events: []
})

/** Runs `action` on `controller`. */
function runGraphControl(controller: GraphMap3dController, action: GraphControlAction): void {
  if (action === GraphControlAction.reset) controller.resetView()
  else controller.zoomBy(action === GraphControlAction['zoom-in'] ? -ZOOM_STEP : ZOOM_STEP)
}

/** Button running one camera action of the enclosing 3D graph map. */
export function GraphicsGraphControl(props: IGraphicsGraphControlProps) {
  /** Controller ref of the enclosing graph map. */
  const controllerRef = useContext(GraphMap3dContext)
  /** Action this control runs. */
  const action = props.action ?? GraphControlAction.reset

  return (
    <button
      type="button"
      {...(props.attrs as object)}
      data-testid={props.testId}
      data-graph-action={action}
      aria-label={props.label}
      title={props.label}
      onClick={() => {
        if (controllerRef?.current) runGraphControl(controllerRef.current, action)
      }}
      className={props.className}
      style={props.style}
    >
      {props.glyph ?? props.label}
    </button>
  )
}
