/** Chart colours read from CSS variables on the document root; missing variables are undefined. */
export type IChartTheme = {
  readonly primary?: string
  readonly palette?: readonly string[]
  readonly text?: string
  readonly muted?: string
  readonly background?: string
  readonly grid?: string
}

/** CSS variable of each theme key. Fixed six-key table. */
const THEME_VARIABLES = {
  primary: '--chart-primary',
  text: '--chart-text',
  muted: '--chart-muted',
  background: '--chart-background',
  grid: '--chart-grid'
} as const

/** CSS variable of the palette: comma-separated colours. */
const PALETTE_VARIABLE = '--chart-palette'

/** Splits a comma-separated colour list, keeping commas inside `rgb(…)` and similar functions. */
export function splitColors(list: string): string[] {
  /** Colours found. */
  const colors: string[] = []
  /** Parenthesis depth. */
  let depth = 0
  /** Start of the current colour. */
  let start = 0
  for (let index = 0; index < list.length; index += 1) {
    /** Character at the index. */
    const char = list[index]
    if (char === '(') depth += 1
    else if (char === ')') depth -= 1
    else if (char === ',' && depth === 0) {
      colors.push(list.slice(start, index).trim())
      start = index + 1
    }
  }
  colors.push(list.slice(start).trim())
  return colors.filter((color) => color !== '')
}

/** Reads the chart theme from the root of the element's document. */
export function readChartTheme(element: Element): IChartTheme {
  /** Computed style of the document root. */
  const style = getComputedStyle(element.ownerDocument.documentElement)
  /** Theme being built. */
  const theme: Record<string, unknown> = {}
  // The key table has a compile-time size of five.
  for (const [key, variable] of Object.entries(THEME_VARIABLES)) {
    /** Variable value. */
    const value = style.getPropertyValue(variable).trim()
    if (value !== '') theme[key] = value
  }
  /** Palette value. */
  const palette = style.getPropertyValue(PALETTE_VARIABLE).trim()
  if (palette !== '') theme.palette = splitColors(palette)
  return theme as IChartTheme
}

/** Palette of a theme: `palette`, else `[primary]`, else empty. */
export function paletteOf(theme: IChartTheme): readonly string[] {
  return theme.palette ?? (theme.primary === undefined ? [] : [theme.primary])
}

/** Something that re-reads the theme. */
export type IThemed = { refreshTheme(): void }

/** Live chart instances per host, so `refreshCharts(host)` reaches every chart of a host. */
const CHARTS = new WeakMap<object, Set<IThemed>>()

/** Registers a chart of a host; returns the removal. */
export function trackChart(host: object, chart: IThemed): () => void {
  /** Charts of the host. */
  let charts = CHARTS.get(host)
  if (charts === undefined) {
    charts = new Set()
    CHARTS.set(host, charts)
  }
  charts.add(chart)
  return () => charts.delete(chart)
}

/** Makes every chart of a host read the theme again (call it after changing the CSS variables). */
export function refreshCharts(host: object): void {
  for (const chart of CHARTS.get(host) ?? []) chart.refreshTheme()
}
