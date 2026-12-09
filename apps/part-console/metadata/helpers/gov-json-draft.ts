/**
 * Drafts of JSON materials (presets, policies, pages and the other `JSON_MATERIAL_KINDS`): their
 * source is one JSON object, so the Material Center drafts, reads and edits them here instead of
 * through the service's `defineXXX` parser.
 */
import { defineHelper } from '@migaia/part-host'
import { JSON_MATERIAL_KINDS } from '@migaia/part-contract/commands'

/** `JSON_MATERIAL_KINDS` as a set. */
const JSON_KINDS: ReadonlySet<string> = new Set(JSON_MATERIAL_KINDS)

/** Whether drafts of `kind` are JSON. */
export function isJsonMaterialKind(kind: string): boolean {
  return JSON_KINDS.has(kind)
}

/** Draft object of a new material: a policy starts with its rule fields, a preset with plugins. */
function draftObject(kind: string, id: string): Readonly<Record<string, unknown>> {
  if (kind === 'policy') {
    return { allowedIntegrations: [], requiredChecks: [], requireShipApproval: false }
  }
  if (kind === 'preset') return { id, plugins: [] }
  return { id }
}

/** Text of `config` as a draft source: two-space JSON ending in a newline. */
function sourceOf(config: Readonly<Record<string, unknown>>): string {
  return `${JSON.stringify(config, null, 2)}\n`
}

/** Source of a new JSON material of `kind` named `id`. */
export function jsonDraftTemplate(kind: string, id: string): string {
  return sourceOf(draftObject(kind, id))
}

/** The object `source` holds, or undefined when it is not one JSON object. */
export function readJsonDraft(source: string): Readonly<Record<string, unknown>> | undefined {
  try {
    /** Parsed source. */
    const parsed: unknown = JSON.parse(source)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Readonly<Record<string, unknown>>)
      : undefined
  } catch {
    // Unreadable source is a normal draft state; the caller shows `gov.jsonInvalid`.
    return undefined
  }
}

/**
 * Value a structured cell gives to its field: `list` splits comma-separated text into trimmed,
 * non-empty entries, `flag` takes the switch state, any other column keeps the text.
 */
export function jsonCellValue(column: string, value: unknown): unknown {
  if (column === 'flag') return value === true
  /** Typed text. */
  const text = typeof value === 'string' ? value : ''
  if (column !== 'list') return text
  return text
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
}

/** Text last typed into the list cell of `field`; `field` is empty when none was typed. */
export type IGovListDraft = { readonly field: string; readonly text: string }

/**
 * Text the list cell of `field` shows for `list`: the typed text while it still reads as `list`, so
 * a half-typed entry such as `lint, ` keeps its tail; else the list joined with commas.
 */
export function listCellText(
  draft: IGovListDraft | undefined,
  field: string,
  list: readonly string[]
): string {
  if (draft === undefined || draft.field !== field) return list.join(', ')
  /** List the typed text reads as. */
  const typed = jsonCellValue('list', draft.text) as readonly string[]
  /** True when the typed text reads as `list`, entry by entry. */
  const same = typed.length === list.length && typed.every((entry, i) => entry === list[i])
  return same ? draft.text : list.join(', ')
}

/** `source` with `field` set to `value`, or undefined when `source` is not one JSON object. */
export function withJsonField(
  source: string,
  field: string,
  value: unknown
): { readonly source: string; readonly config: Readonly<Record<string, unknown>> } | undefined {
  /** Config before the edit. */
  const config = readJsonDraft(source)
  if (config === undefined) return undefined
  /** Config after the edit. */
  const next = { ...config, [field]: value }
  return { source: sourceOf(next), config: next }
}

export default defineHelper({})

/**
 * `source` of a material of `kind` saved as asset `id`: a JSON material whose object names an `id`
 * gets `id` there, so a template id such as `my-preset` cannot differ from the asset; any other
 * source is returned unchanged.
 */
export function jsonSourceWithId(kind: string, source: string, id: string): string {
  if (!isJsonMaterialKind(kind)) return source
  /** Config of the draft. */
  const config = readJsonDraft(source)
  if (config === undefined || !Object.hasOwn(config, 'id') || config.id === id) return source
  return sourceOf({ ...config, id })
}
