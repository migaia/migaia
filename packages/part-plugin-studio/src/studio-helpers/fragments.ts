/**
 * Fragment helpers of the studio: the save-as-fragment dialog draft (names and an id slugged from
 * the English name), the parameters a fragment can promote from its root part, the fragment `props`
 * map the fragment editor writes, and the parameter rows of a fragment instance.
 */
import { isEditableTextProp } from './i18n-catalog.ts'

/** Parameter type of a text prop: edited in zh and en side by side. */
export const FRAGMENT_TEXT_PARAM = 'text'

/** Unit id rule of a fragment, as the host checks it before writing. */
const FRAGMENT_ID = /^[a-z0-9][a-z0-9-]*$/

/** Runs of characters that cannot appear in a unit id. */
const NON_ID_RUN = /[^a-z0-9]+/g

/** Leading and trailing dashes left by the slug. */
const EDGE_DASHES = /^-+|-+$/g

/** One fragment parameter: a root prop name and its type. */
export type IFragmentParam = {
  readonly name: string
  readonly type: string
}

/** One parameter of a fragment instance with its current value: zh/en for text, else `value`. */
export type IFragmentParamRow = IFragmentParam & {
  readonly zh: string
  readonly en: string
  readonly value: string
}

/** State of the save-as-fragment dialog. */
export type IFragmentDraft = {
  readonly zh: string
  readonly en: string
  readonly id: string
  /** True once the user typed the id; the English name no longer rewrites it. */
  readonly idEdited: boolean
}

/** Field of the save-as-fragment dialog. */
export type IFragmentDraftField = 'zh' | 'en' | 'id'

/** Unit id slugged from an English name: lowercase words joined by dashes. */
export function fragmentSlug(name: string): string {
  return name.toLowerCase().replace(NON_ID_RUN, '-').replace(EDGE_DASHES, '')
}

/** Dialog draft after `field` changed to `value`; the id follows the English name until edited. */
export function nextFragmentDraft(
  draft: IFragmentDraft,
  field: IFragmentDraftField,
  value: string
): IFragmentDraft {
  if (field === 'id') return { ...draft, id: value, idEdited: true }
  if (field === 'zh') return { ...draft, zh: value }
  return { ...draft, en: value, id: draft.idEdited ? draft.id : fragmentSlug(value) }
}

/** True when both names are filled and the id is a valid unit id. */
export function fragmentDraftReady(draft: IFragmentDraft): boolean {
  return draft.zh.trim() !== '' && draft.en.trim() !== '' && FRAGMENT_ID.test(draft.id)
}

/**
 * Parameter type of root prop `name`: `text` for human-facing text (a message reference or a
 * text-named string prop), else the declared prop type.
 */
function paramTypeOf(name: string, spec: unknown, rootValue: unknown): string {
  /** Declared prop type. */
  const type =
    typeof spec === 'string' ? spec : String((spec as { type?: unknown } | null)?.type ?? 'any')
  /** Declared options of an enum prop. */
  const options = (spec as { options?: readonly string[] } | null)?.options
  return isEditableTextProp(name, type, options, rootValue) ? FRAGMENT_TEXT_PARAM : type
}

/**
 * Root part props a fragment can still promote to parameters, in declaration order, each typed by
 * its spec and the root's current value.
 */
export function fragmentParamCandidates(
  partProps: Readonly<Record<string, unknown>> | undefined,
  rootProps: Readonly<Record<string, unknown>> | undefined,
  params: Readonly<Record<string, string>> | undefined
): IFragmentParam[] {
  /** Promotable props. */
  const out: IFragmentParam[] = []
  for (const [name, spec] of Object.entries(partProps ?? {})) {
    if (params !== undefined && Object.hasOwn(params, name)) continue
    out.push({ name, type: paramTypeOf(name, spec, rootProps?.[name]) })
  }
  return out
}

/** Fragment `props` map with parameter `name` of `type` added. */
export function fragmentParamsWith(
  params: Readonly<Record<string, string>> | undefined,
  name: string,
  type: string
): Record<string, string> {
  return { ...params, [name]: type }
}

/** Fragment `props` map without `name`; null (delete the field) once no parameter is left. */
export function fragmentParamsWithout(
  params: Readonly<Record<string, string>>,
  name: string
): Record<string, string> | null {
  /** Remaining parameters. */
  const next: Record<string, string> = {}
  /** Whether any parameter remains. */
  let any = false
  for (const [key, type] of Object.entries(params)) {
    if (key === name) continue
    next[key] = type
    any = true
  }
  return any ? next : null
}

/** Text of `value` in `locale` when it is a `{ zh, en }` literal, else empty. */
function localeText(value: unknown, locale: 'zh' | 'en'): string {
  if (value === null || typeof value !== 'object') return ''
  /** Text of the locale. */
  const text = (value as Readonly<Record<string, unknown>>)[locale]
  return typeof text === 'string' ? text : ''
}

/** Parameter rows of an instance: one per fragment prop, with the instance's current value. */
export function instanceParamRows(
  params: Readonly<Record<string, string>> | undefined,
  instanceProps: Readonly<Record<string, unknown>> | undefined
): IFragmentParamRow[] {
  /** Rows in declaration order. */
  const rows: IFragmentParamRow[] = []
  for (const [name, type] of Object.entries(params ?? {})) {
    /** Current instance value. */
    const value = instanceProps?.[name]
    rows.push(
      type === FRAGMENT_TEXT_PARAM
        ? { name, type, zh: localeText(value, 'zh'), en: localeText(value, 'en'), value: '' }
        : {
            name,
            type,
            zh: '',
            en: '',
            value:
              value === undefined || value === null
                ? ''
                : typeof value === 'object'
                  ? JSON.stringify(value)
                  : String(value)
          }
    )
  }
  return rows
}

/** Fragment `props` map of a parameter list, in list order. */
export function fragmentParamsRecord(params: readonly IFragmentParam[]): Record<string, string> {
  /** Map being built. */
  const out: Record<string, string> = {}
  for (const param of params) out[param.name] = param.type
  return out
}

/**
 * Instance value of a non-text parameter typed `type` from its field text: a number or boolean for
 * those types, else the text; undefined (remove the instance value) for an empty field.
 */
export function paramValueOf(type: string, text: string): unknown {
  /** Field text without surrounding spaces. */
  const trimmed = text.trim()
  if (trimmed === '') return undefined
  if (type === 'number') return Number.isFinite(Number(trimmed)) ? Number(trimmed) : trimmed
  if (type === 'boolean') return trimmed === 'true'
  return text
}

/**
 * Instance value of a text parameter: the filled locales only, so a blank locale falls back to the
 * fragment's own text; undefined (remove the instance value) when both are blank.
 */
export function textParamValue(zh: string, en: string): Record<string, string> | undefined {
  /** Filled locales. */
  const out: Record<string, string> = {}
  if (zh.trim() !== '') out.zh = zh
  if (en.trim() !== '') out.en = en
  return out.zh === undefined && out.en === undefined ? undefined : out
}
