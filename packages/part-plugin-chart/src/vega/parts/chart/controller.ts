/**
 * Imperative Vega-Embed lifecycle controller (`VegaController`) for `chart-vega:chart`. Calls
 * `vegaEmbed(...)` directly, handles async cancellation cleanly, and finalizes Vega views on
 * unmount or spec change.
 */
import vegaEmbed, { type Result as IVegaEmbedResult, type VisualizationSpec } from 'vega-embed'
import { reportVegaError } from '../../error-code.ts'

/** Default Vega-Lite specification rendered when no explicit `spec` prop is provided. */
const DEFAULT_VEGA_SPEC: Readonly<Record<string, unknown>> = {
  $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
  width: 'container',
  data: {
    values: [
      { category: 'A', amount: 28 },
      { category: 'B', amount: 55 },
      { category: 'C', amount: 43 },
      { category: 'D', amount: 91 }
    ]
  },
  mark: 'bar',
  encoding: {
    x: { field: 'category', type: 'nominal' },
    y: { field: 'amount', type: 'quantitative' }
  }
}

/**
 * Owns one `vega-embed` render lifecycle bound to a container `HTMLDivElement`. Prevents stale
 * async completions from mutating or leaking views after disposal.
 */
export class VegaController {
  /** Mounted container div hosting the embedded Vega view. */
  readonly #host: HTMLDivElement
  /** Active `vegaEmbed` result handle finalized on teardown. */
  #result: IVegaEmbedResult | null = null
  /** True after disposal or cancellation. */
  #disposed = false

  /** Creates a controller attached to `host`. */
  constructor(host: HTMLDivElement) {
    this.#host = host
  }

  /** Embeds `spec` asynchronously and returns a synchronous dispose callback. */
  start(spec: Readonly<Record<string, unknown>> | undefined): () => void {
    void this.#embed(spec)
    return () => this.dispose()
  }

  /** Finalizes any active Vega view and marks the controller disposed. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#result?.finalize()
    this.#result = null
  }

  /** Executes `vegaEmbed(...)` directly and registers cleanup once resolved. */
  async #embed(spec: Readonly<Record<string, unknown>> | undefined): Promise<void> {
    /** Specification object passed to `vegaEmbed`, defaulting to a built-in Vega-Lite bar chart. */
    const resolved = (spec ? { ...spec } : { ...DEFAULT_VEGA_SPEC }) as VisualizationSpec
    try {
      /** Embedded Vega view result returned by `vegaEmbed`. */
      const result = await vegaEmbed(this.#host, resolved, { actions: false, renderer: 'svg' })
      if (this.#disposed) {
        result.finalize()
        return
      }
      this.#result = result
      this.#host.dataset.chartReady = 'true'
    } catch (error) {
      if (!this.#disposed) {
        reportVegaError('CHART_FAILED', 'Vega-Embed rendering failed', error)
      }
    }
  }
}

/** Mounts a `VegaController` inside a React effect for `spec`. */
export function mountVegaController(
  host: HTMLDivElement | null,
  spec: Readonly<Record<string, unknown>> | undefined
): (() => void) | undefined {
  if (!host) return undefined
  /** Newly created Vega controller bound to `host`. */
  const controller = new VegaController(host)
  return controller.start(spec)
}
