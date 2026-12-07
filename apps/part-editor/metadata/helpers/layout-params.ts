/**
 * Props a page passes its layout (`layoutProps`): the rows the page settings panel shows for the
 * props the picked layout declares, and the page write of one typed value.
 */
import { defineHelper } from '@migaia/part-host'
import type { IPageSettingsChange } from '@migaia/part-plugin-studio'
import type { ILayoutParamDraft } from '../stores/ui.ts'
import type { IPage, IUnit } from '../types.ts'

/**
 * One layout prop row: its name, declared type, shown value (typed over the stored one), stored
 * value, whether data feeds it, and the hint its empty input shows.
 */
export type ILayoutParamRow = {
  readonly key: string
  readonly name: string
  readonly type: string
  readonly value: string
  readonly stored: string
  readonly bound: boolean
  readonly placeholder: string
}

/** Hints of an empty row: a bound prop, and a switch prop. */
export type ILayoutParamHints = { readonly bound: string; readonly boolean: string }

/** Words that switch a boolean prop on; anything else typed switches it off. */
const ON_WORDS = new Set(['true', 'yes', 'on', '1', '是', '开'])

/** Page fields this helper reads. */
type ILayoutPageFields = {
  readonly layout?: unknown
  readonly layoutProps?: Readonly<Record<string, unknown>>
}

/** Declared type of a prop spec: its name, or the `type` of a spec object; text by default. */
function propType(spec: unknown): string {
  if (typeof spec === 'string') return spec
  /** Type of a spec object. */
  const type = (spec as { readonly type?: unknown } | null)?.type
  return typeof type === 'string' ? type : 'string'
}

/** Stored value of a passed prop as text: empty when unset or bound. */
function storedText(value: unknown): string {
  return value === undefined || value === null || typeof value === 'object' ? '' : String(value)
}

/**
 * Rows of the props the layout of `page` declares, `draft` shown over its row while the stored
 * value is still the one it was typed over; none without a layout or a known one.
 */
export function layoutParamRows(
  page: IPage | undefined,
  units: readonly IUnit[],
  draft: ILayoutParamDraft,
  hints: ILayoutParamHints
): ILayoutParamRow[] {
  /** Page fields read. */
  const fields = page as ILayoutPageFields | undefined
  if (typeof fields?.layout !== 'string') return []
  /** Picked layout unit. */
  const unit = units.find((entry) => entry.kind === 'layout' && entry.id === fields.layout)
  /** Declared props. */
  const props = ((unit?.config as { readonly props?: unknown } | undefined)?.props ??
    {}) as Readonly<Record<string, unknown>>
  /** Values the page passes. */
  const passed = fields.layoutProps ?? {}
  return Object.entries(props).map(([name, spec]) => {
    /** Passed value. */
    const value = passed[name]
    /** True when a binding or a message feeds the prop. */
    const bound = value !== null && typeof value === 'object'
    /** Stored value as text. */
    const stored = storedText(value)
    /** True when the draft was typed over this row's stored value. */
    const typed = draft.pageId === page?.id && draft.name === name && draft.base === stored
    /** Declared type. */
    const type = propType(spec)
    return {
      key: name,
      name,
      type,
      value: typed ? draft.text : stored,
      stored,
      bound,
      placeholder: bound ? hints.bound : type === 'boolean' ? hints.boolean : ''
    }
  })
}

/** `text` as a value of prop type `type`: a finite number, a switch state, or the text. */
function typedValue(type: string, text: string): unknown {
  if (type === 'boolean') return ON_WORDS.has(text.toLowerCase())
  if (type === 'number') return Number.isFinite(Number(text)) ? Number(text) : text
  return text
}

/** Page write setting layout prop `name` of `page` to `raw`; a blank value removes the prop. */
export function layoutParamChange(
  page: IPage,
  name: string,
  type: string,
  raw: string
): IPageSettingsChange {
  /** Values the page passes after the change. */
  const passed: Record<string, unknown> = { ...(page as ILayoutPageFields).layoutProps }
  /** Value without surrounding blanks. */
  const text = raw.trim()
  if (text === '') delete passed[name]
  else passed[name] = typedValue(type, text)
  return {
    op: 'field',
    field: 'layoutProps',
    value: Object.keys(passed).length > 0 ? passed : null
  }
}

export default defineHelper({})
