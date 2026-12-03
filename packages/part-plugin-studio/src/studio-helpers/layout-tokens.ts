/**
 * Pure theme-token spacing & layout utilities for E4 Phase 1 Layout Editor (§2.5) and Responsive
 * Overrides (§2.6). Base desktop edits write Tailwind utility tokens to `node.className` so
 * unlayered `@media` rules in `node-styles.css` override them cleanly at narrower breakpoints.
 */
import type { INodeResponsiveLayoutSpec, INodeResponsiveSpec } from '@migaia/part-host'
import type { INode, IUnit } from '../helpers/types.ts'

/** One spacing token option derived from the active project's theme tokens. */
export type ISpacingTokenOption = {
  readonly token: string
  readonly px: string
  readonly twScale: string
  readonly label: string
}

/** Structured layout patch emitted by `StudioLayoutEditor`. */
export type ILayoutPatch = {
  readonly display?: 'flex' | 'grid' | 'block'
  readonly direction?: 'row' | 'column'
  readonly wrap?: 'nowrap' | 'wrap'
  readonly gap?: string
  readonly align?: 'start' | 'center' | 'end' | 'stretch'
  readonly justify?: 'start' | 'center' | 'end' | 'between' | 'around' | 'evenly'
  readonly columns?: string
  readonly colSpan?: number
  readonly rowSpan?: number
  readonly padding?: string
  readonly margin?: string
  readonly hidden?: boolean
}

/** Resolved active layout values displayed in `StudioLayoutEditor` for the active breakpoint. */
export type ILayoutView = {
  readonly display: 'flex' | 'grid' | 'block'
  readonly direction: 'row' | 'column'
  readonly wrap: 'nowrap' | 'wrap'
  readonly gap: string
  readonly align: string
  readonly justify: string
  readonly columns: string
  readonly colSpan: string
  readonly rowSpan: string
  readonly padding: string
  readonly margin: string
  readonly hidden: boolean
}

/** Fallback spacing scale when the target project declares no `--s*` theme tokens. */
const DEFAULT_SPACING_TOKENS: readonly ISpacingTokenOption[] = [
  { token: '--s0', px: '0px', twScale: '0', label: '0px' },
  { token: '--s1', px: '4px', twScale: '1', label: '4px (--s1)' },
  { token: '--s2', px: '8px', twScale: '2', label: '8px (--s2)' },
  { token: '--s3', px: '12px', twScale: '3', label: '12px (--s3)' },
  { token: '--s4', px: '16px', twScale: '4', label: '16px (--s4)' },
  { token: '--s5', px: '20px', twScale: '5', label: '20px (--s5)' },
  { token: '--s6', px: '24px', twScale: '6', label: '24px (--s6)' },
  { token: '--s8', px: '32px', twScale: '8', label: '32px (--s8)' },
  { token: '--s10', px: '40px', twScale: '10', label: '40px (--s10)' },
  { token: '--s12', px: '48px', twScale: '12', label: '48px (--s12)' },
  { token: '--s16', px: '64px', twScale: '16', label: '64px (--s16)' }
]

/** Tailwind token prefixes replaced when updating one layout aspect on base `node.className`. */
const DISPLAY_CLASSES = new Set(['flex', 'grid', 'block', 'inline-flex', 'inline-grid'])
const DIRECTION_CLASSES = new Set(['flex-row', 'flex-col', 'flex-row-reverse', 'flex-col-reverse'])
const WRAP_CLASSES = new Set(['flex-wrap', 'flex-nowrap', 'flex-wrap-reverse'])
const ALIGN_CLASSES = new Set([
  'items-start',
  'items-center',
  'items-end',
  'items-stretch',
  'items-baseline'
])
const JUSTIFY_CLASSES = new Set([
  'justify-start',
  'justify-center',
  'justify-end',
  'justify-between',
  'justify-around',
  'justify-evenly'
])

/** Maps a CSS pixel string (`"24px"`) to its Tailwind spacing scale token (`"6"`). */
function pxToTwScale(px: string): string {
  const num = Number.parseFloat(px)
  if (!Number.isFinite(num) || num < 0) return '0'
  const scale = num / 4
  return Number.isInteger(scale) ? String(scale) : `[${px}]`
}

/** Maps a Tailwind scale token (`"6"`) to its pixel string (`"24px"`). */
function twScaleToPx(scale: string): string {
  if (scale.startsWith('[') && scale.endsWith(']')) return scale.slice(1, -1)
  const num = Number(scale)
  if (!Number.isFinite(num)) return ''
  return `${num * 4}px`
}

/** Extracts ordered spacing token options from the project's theme units (with canonical fallback). */
export function extractThemeSpacingTokens(
  units: readonly IUnit[] | undefined
): readonly ISpacingTokenOption[] {
  const extracted: ISpacingTokenOption[] = []
  const seenPx = new Set<string>()
  for (const unit of units ?? []) {
    if (unit.kind !== 'theme') continue
    const cfg = unit.config as
      | {
          readonly default?: string
          readonly tokens?: Readonly<Record<string, Readonly<Record<string, string>>>>
        }
      | undefined
    const defaultSet = cfg?.tokens?.[cfg.default ?? 'dark'] ?? Object.values(cfg?.tokens ?? {})[0]
    if (!defaultSet) continue
    for (const [key, val] of Object.entries(defaultSet)) {
      if (!/^--s\d+(?:\.\d+)?$/.test(key) || typeof val !== 'string') continue
      const px = val.trim()
      if (!px.endsWith('px') || seenPx.has(px)) continue
      seenPx.add(px)
      extracted.push({ token: key, px, twScale: pxToTwScale(px), label: `${px} (${key})` })
    }
    break
  }
  if (extracted.length < 4) return DEFAULT_SPACING_TOKENS
  if (!seenPx.has('0px')) {
    extracted.unshift({ token: '--s0', px: '0px', twScale: '0', label: '0px' })
  }
  return extracted
}

/** Maps grid column count (`"2"`) to CSS `grid-template-columns` (`"repeat(2, minmax(0, 1fr))"`). */
function columnsCountToCss(cols: string): string {
  if (/^\d+$/.test(cols)) return `repeat(${cols}, minmax(0, 1fr))`
  return cols
}

/** Maps a CSS `grid-template-columns` string back to its column count token when simple. */
function cssToColumnsCount(css: string | undefined): string {
  if (!css) return ''
  const rep = /^repeat\((\d+),/.exec(css.trim())
  if (rep) return rep[1] ?? ''
  return css.trim()
}

/** Reads the effective layout values for `node` at `deviceWidth` (`desktop` | `tablet` | `mobile`). */
export function readNodeLayoutView(
  node: INode,
  deviceWidth: 'desktop' | 'tablet' | 'mobile'
): ILayoutView {
  const tokens = (node.className ?? '').split(/\s+/).filter(Boolean)
  let display: 'flex' | 'grid' | 'block' = 'flex'
  let direction: 'row' | 'column' = node.props?.direction === 'row' ? 'row' : 'column'
  let wrap: 'nowrap' | 'wrap' = node.props?.wrap === true ? 'wrap' : 'nowrap'
  let gap =
    node.props?.gap !== undefined && node.props?.gap !== ''
      ? twScaleToPx(String(node.props.gap))
      : ''
  let align = typeof node.props?.align === 'string' ? node.props.align : ''
  let justify = typeof node.props?.justify === 'string' ? node.props.justify : ''
  let columns = ''
  let colSpan = ''
  let rowSpan = ''
  let padding =
    node.props?.padding !== undefined && node.props?.padding !== ''
      ? twScaleToPx(String(node.props.padding))
      : ''
  let margin = ''
  let hidden = false

  for (const cls of tokens) {
    if (cls === 'grid') display = 'grid'
    else if (cls === 'block') display = 'block'
    else if (cls === 'flex') display = 'flex'
    else if (cls === 'flex-row') direction = 'row'
    else if (cls === 'flex-col') direction = 'column'
    else if (cls === 'flex-wrap') wrap = 'wrap'
    else if (cls === 'flex-nowrap') wrap = 'nowrap'
    else if (cls.startsWith('gap-')) gap = twScaleToPx(cls.slice(4))
    else if (cls.startsWith('items-')) align = cls.slice(6)
    else if (cls.startsWith('justify-')) justify = cls.slice(8)
    else if (cls.startsWith('grid-cols-')) columns = cls.slice(10)
    else if (cls.startsWith('col-span-')) colSpan = cls.slice(9)
    else if (cls.startsWith('row-span-')) rowSpan = cls.slice(9)
    else if (cls.startsWith('p-')) padding = twScaleToPx(cls.slice(2))
    else if (cls.startsWith('m-')) margin = twScaleToPx(cls.slice(2))
    else if (cls === 'hidden') hidden = true
  }

  if (deviceWidth !== 'desktop') {
    const bpSpec = node.responsive?.[deviceWidth]
    if (bpSpec !== undefined) {
      if (bpSpec.hidden !== undefined) hidden = bpSpec.hidden
      const l = bpSpec.layout
      if (l?.display) display = l.display
      if (l?.direction) direction = l.direction
      if (l?.wrap) wrap = l.wrap
      if (l?.gap) gap = l.gap
      if (l?.align) align = l.align
      if (l?.justify) justify = l.justify
      if (l?.columns) columns = cssToColumnsCount(l.columns)
      if (l?.colSpan !== undefined) colSpan = String(l.colSpan)
      if (l?.rowSpan !== undefined) rowSpan = String(l.rowSpan)
      if (l?.padding) padding = l.padding
      if (l?.margin) margin = l.margin
    } else {
      hidden = false
    }
  }

  return {
    display,
    direction,
    wrap,
    gap,
    align,
    justify,
    columns,
    colSpan,
    rowSpan,
    padding,
    margin,
    hidden
  }
}

/** Resolves a pixel value (`"24px"`) to its Tailwind spacing scale token using `pxScaleMap`. */
function resolveSpacingScale(pxScaleMap: ReadonlyMap<string, string>, px: string): string {
  return pxScaleMap.get(px) ?? pxToTwScale(px)
}

/** Updates Tailwind utility tokens in `existingClassName` for a base (`desktop`) layout edit. */
export function applyBaseLayoutClassName(
  existingClassName: string | undefined,
  patch: ILayoutPatch,
  spacingTokens: readonly ISpacingTokenOption[]
): string {
  const pxScaleMap = new Map<string, string>()
  for (const opt of spacingTokens) pxScaleMap.set(opt.px, opt.twScale)

  let list = (existingClassName ?? '').split(/\s+/).filter(Boolean)

  if (patch.display !== undefined) {
    list = list.filter((c) => !DISPLAY_CLASSES.has(c))
    list.push(patch.display)
  }
  if (patch.direction !== undefined) {
    list = list.filter((c) => !DISPLAY_CLASSES.has(c) && !DIRECTION_CLASSES.has(c))
    list.push('flex', patch.direction === 'row' ? 'flex-row' : 'flex-col')
  }
  if (patch.wrap !== undefined) {
    list = list.filter((c) => !WRAP_CLASSES.has(c))
    list.push(patch.wrap === 'wrap' ? 'flex-wrap' : 'flex-nowrap')
  }
  if (patch.gap !== undefined) {
    list = list.filter((c) => !c.startsWith('gap-'))
    if (patch.gap !== '') list.push(`gap-${resolveSpacingScale(pxScaleMap, patch.gap)}`)
  }
  if (patch.align !== undefined) {
    list = list.filter((c) => !ALIGN_CLASSES.has(c))
    list.push(`items-${patch.align}`)
  }
  if (patch.justify !== undefined) {
    list = list.filter((c) => !JUSTIFY_CLASSES.has(c))
    list.push(`justify-${patch.justify}`)
  }
  if (patch.columns !== undefined) {
    list = list.filter((c) => !c.startsWith('grid-cols-'))
    if (patch.columns !== '') {
      list = list.filter((c) => !DISPLAY_CLASSES.has(c))
      list.push('grid', `grid-cols-${patch.columns}`)
    }
  }
  if (patch.colSpan !== undefined) {
    list = list.filter((c) => !c.startsWith('col-span-'))
    if (patch.colSpan > 0) list.push(`col-span-${patch.colSpan}`)
  }
  if (patch.rowSpan !== undefined) {
    list = list.filter((c) => !c.startsWith('row-span-'))
    if (patch.rowSpan > 0) list.push(`row-span-${patch.rowSpan}`)
  }
  if (patch.padding !== undefined) {
    list = list.filter((c) => !c.startsWith('p-'))
    if (patch.padding !== '') list.push(`p-${resolveSpacingScale(pxScaleMap, patch.padding)}`)
  }
  if (patch.margin !== undefined) {
    list = list.filter((c) => !c.startsWith('m-'))
    if (patch.margin !== '') list.push(`m-${resolveSpacingScale(pxScaleMap, patch.margin)}`)
  }
  if (patch.hidden !== undefined) {
    list = list.filter((c) => c !== 'hidden')
    if (patch.hidden) list.push('hidden')
  }
  return list.join(' ')
}

/** Merges a layout or visibility patch into `node.responsive[breakpoint]` for narrower widths. */
export function applyResponsiveLayoutPatch(
  existingResponsive: Readonly<Record<string, INodeResponsiveSpec>> | undefined,
  breakpoint: 'tablet' | 'mobile',
  patch: ILayoutPatch
): Readonly<Record<string, INodeResponsiveSpec>> {
  const prevSpec = existingResponsive?.[breakpoint] ?? {}
  const prevLayout = prevSpec.layout ?? {}
  const nextLayout: Record<string, unknown> = { ...prevLayout }

  if (patch.display !== undefined) nextLayout.display = patch.display
  if (patch.direction !== undefined) {
    nextLayout.display = 'flex'
    nextLayout.direction = patch.direction
  }
  if (patch.wrap !== undefined) nextLayout.wrap = patch.wrap
  if (patch.gap !== undefined) {
    if (patch.gap === '') delete nextLayout.gap
    else nextLayout.gap = patch.gap
  }
  if (patch.align !== undefined) {
    nextLayout.align =
      patch.align === 'start' ? 'flex-start' : patch.align === 'end' ? 'flex-end' : patch.align
  }
  if (patch.justify !== undefined) {
    const justifyMap: Readonly<Record<string, string>> = {
      start: 'flex-start',
      center: 'center',
      end: 'flex-end',
      between: 'space-between',
      around: 'space-around',
      evenly: 'space-evenly'
    }
    nextLayout.justify = justifyMap[patch.justify] ?? patch.justify
  }
  if (patch.columns !== undefined) {
    if (patch.columns === '') delete nextLayout.columns
    else {
      nextLayout.display = 'grid'
      nextLayout.columns = columnsCountToCss(patch.columns)
    }
  }
  if (patch.colSpan !== undefined) {
    if (patch.colSpan > 0) nextLayout.colSpan = patch.colSpan
    else delete nextLayout.colSpan
  }
  if (patch.rowSpan !== undefined) {
    if (patch.rowSpan > 0) nextLayout.rowSpan = patch.rowSpan
    else delete nextLayout.rowSpan
  }
  if (patch.padding !== undefined) {
    if (patch.padding === '') delete nextLayout.padding
    else nextLayout.padding = patch.padding
  }
  if (patch.margin !== undefined) {
    if (patch.margin === '') delete nextLayout.margin
    else nextLayout.margin = patch.margin
  }

  const nextSpec: INodeResponsiveSpec = {
    ...prevSpec,
    ...(Object.keys(nextLayout).length > 0
      ? { layout: nextLayout as INodeResponsiveLayoutSpec }
      : {}),
    ...(patch.hidden !== undefined ? { hidden: patch.hidden } : {})
  }
  return { ...existingResponsive, [breakpoint]: nextSpec }
}
