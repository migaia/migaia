/**
 * Connects `graphics:graph-map-3d` to its controller: the refs of the elements the map draws into,
 * and the effects that start, update and stop the controller.
 */
import { useEffect, useRef } from 'react'
import { graph3dParams } from './chrome.ts'
import { mountGraphMap3dController, type GraphMap3dController } from './controller.ts'
import type { IGraphicsGraphMap3dProps } from './types.ts'

/** Runs the map controller of one mounted part and returns its elements, controller and parameters. */
export function useGraphMap3d(props: IGraphicsGraphMap3dProps) {
  /** Wrapper element ref hosting `data-graph3d-*` attributes. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Target canvas ref rendered by Three.js or Canvas2D fallback. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Transparent 2D overlay canvas ref for collision-avoided labels. */
  const labelCanvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Compact top-down minimap canvas ref. */
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Floating hover tooltip ref. */
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  /** Active imperative `GraphMap3dController` ref, shared with control children. */
  const controllerRef = useRef<GraphMap3dController | null>(null)
  /** Controller parameters; the size falls back until the container has laid out. */
  const params = graph3dParams(props, props.width ?? 760, props.height ?? 520)

  useEffect(
    () =>
      mountGraphMap3dController(
        hostRef.current,
        canvasRef.current,
        tooltipRef.current,
        params,
        controllerRef,
        labelCanvasRef.current,
        minimapCanvasRef.current
      ),
    // These rules decide what is built once; the others are read on every update.
    [params.layers, params.camera, params.scene]
  )
  useEffect(() => {
    controllerRef.current?.update(params)
  }, Object.values(params))

  return { hostRef, canvasRef, labelCanvasRef, minimapCanvasRef, tooltipRef, controllerRef, params }
}
