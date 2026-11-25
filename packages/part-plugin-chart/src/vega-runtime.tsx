/**
 * Browser-safe runtime entry for `@migaia/part-plugin-chart/vega`: tree-shaken Vega-Lite React
 * component (`VegaPart`) with zero `@migaia/part-host` or `codegen.ts` imports.
 */
import { useEffect, useRef, type ReactNode } from 'react'

/** Props for `VegaPart`. */
export type IVegaPartProps = {
  readonly spec?: Readonly<Record<string, unknown>>
  readonly data?: readonly unknown[]
  readonly height?: number
  readonly onSelect?: (detail: unknown) => void
}

/** Real Vega-Lite React component backed by `vega-embed`. */
export function VegaPart({ spec, data, height = 320, onSelect }: IVegaPartProps): ReactNode {
  /** Host DOM element ref. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Latest selection callback. */
  const selectRef = useRef(onSelect)
  selectRef.current = onSelect

  useEffect(() => {
    /** Mounted container element. */
    const el = hostRef.current
    if (!el || !spec) return undefined
    /** Cancellation guard. */
    let cancelled = false
    /** Cleanup handle calling `result.finalize()`. */
    let cleanup: (() => void) | undefined

    void import('vega-embed').then(async ({ default: embed }) => {
      if (cancelled || !hostRef.current) return
      /** Merged Vega-Lite spec injecting `data.values` when `data` prop is provided. */
      const merged = data === undefined ? { ...spec } : { ...spec, data: { values: data } }
      /** Embedded Vega view result. */
      const result = await embed(hostRef.current, merged as never, { actions: false })
      if (cancelled) {
        result.finalize()
        return
      }
      result.view.addEventListener('click', (_event, item) => {
        if (item?.datum !== undefined) selectRef.current?.(item.datum)
      })
      cleanup = () => result.finalize()
    })

    return () => {
      cancelled = true
      cleanup?.()
    }
  }, [spec, data])

  return <div ref={hostRef} style={{ width: '100%', minHeight: height }} />
}
