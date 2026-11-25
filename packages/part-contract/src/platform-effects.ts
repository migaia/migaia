/**
 * Platform effect and derive ids with their argument schemas. Hosts implement them (confirm, dialog
 * resolution, invalidation, state writes, reads, form submit/reset; navigation by the router
 * plugin); this file only registers ids and shapes.
 */
import {
  BOUNDARY_RESET_EFFECT,
  NavigateMode,
  SUBMIT_EFFECT,
  WINDOW_FEATURES_SCHEMA,
  WindowEffect
} from './app-shell.ts'
import { checkJsonValue, type IJsonMismatch } from './json-check.ts'
import { isRecord } from './record.ts'
import { PatchOp } from './state-schedule.ts'
import type { IJsonSchema } from './types.ts'

/** Ids of the platform effects. */
export const PlatformEffect = {
  confirm: 'part.confirm@1',
  dialogResolve: 'part.dialog.resolve@1',
  invalidate: 'part.invalidate@1',
  setState: 'part.set-state@1',
  read: 'part.read@1',
  formSubmit: 'part.form.submit@1',
  formReset: 'part.form.reset@1',
  /** Calls an action a node hook declares (`{ node?, as, action, args? }`). */
  hookCall: 'part.hook.call@1',
  /** Sends an action to a node's part state reducer (`{ node?, type, payload? }`). */
  dispatch: 'part.dispatch@1',
  /** Applies an ordered list of state operations as one transaction (`{ ops }`). */
  statePatch: 'state.patch@1',
  /** Changes the active interface locale (`{ locale }`). */
  localeSet: 'part.locale.set@1'
} as const

/** One platform effect key. */
export type PlatformEffect = keyof typeof PlatformEffect

/**
 * Ids of platform derives: `formsDirty` is true while any guarded form has unsaved changes;
 * `subscriptionPending` is true while a subscription run record (node instance × event) has an
 * active run or a non-empty queue.
 */
export const PlatformDerive = {
  formsDirty: 'part.forms.dirty@1',
  subscriptionPending: 'part.subscription.pending@1',
  i18nError: 'part.i18n.error@1'
} as const

/** One platform derive key. */
export type PlatformDerive = keyof typeof PlatformDerive

/** Effect id of router navigation (implemented by the router plugin). */
export const NAVIGATE_EFFECT = 'router.navigate@1'

/** Pattern of internal paths: one leading slash, not protocol-relative `//` or `/\`. */
export const SAFE_INTERNAL_PATH = '^/(?![/\\\\])'

/** Compiled internal path grammar. */
const SAFE_PATH = new RegExp(SAFE_INTERNAL_PATH, 'u')

/** True for an in-site path such as `/t/a`; false for `//x`, `/\x`, absolute URLs and relative text. */
export function isSafeInternalPath(text: string): boolean {
  return SAFE_PATH.test(text)
}

/** Dialog and choice name grammar. */
const NAME = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[a-z][a-z0-9-]*$' }
/** A field value: a string or a list of strings. */
const FIELD_VALUE = { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] }
/** Field values by field name. */
const VALUES = { type: 'object', additionalProperties: FIELD_VALUE }
/** Nullable choice id; `null` is cancel. */
const CHOICE = { anyOf: [{ type: 'string' }, { type: 'null' }] }

/** Arguments of `part.confirm@1` (host dialog protocol). */
const CONFIRM_ARGS: IJsonSchema = {
  type: 'object',
  properties: {
    name: NAME,
    title: { type: 'string' },
    body: { type: 'string' },
    danger: { type: 'boolean' },
    match: {
      type: 'object',
      properties: { label: { type: 'string' }, value: { type: 'string' } },
      required: ['label', 'value'],
      additionalProperties: false
    },
    choices: {
      type: 'array',
      minItems: 1,
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          id: { ...NAME, pattern: '^(?!cancel$)[a-z][a-z0-9-]*$' },
          label: { type: 'string' }
        },
        required: ['id', 'label'],
        additionalProperties: false
      }
    },
    fields: {
      type: 'array',
      minItems: 1,
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 64, pattern: '^(?!match$)' },
          label: { type: 'string' },
          kind: { type: 'string', enum: ['text', 'textarea', 'select', 'tags'] },
          options: {
            type: 'array',
            minItems: 1,
            maxItems: 64,
            items: {
              type: 'object',
              properties: { value: { type: 'string' }, label: { type: 'string' } },
              required: ['value', 'label'],
              additionalProperties: false
            }
          },
          required: { type: 'boolean' }
        },
        required: ['name', 'label'],
        additionalProperties: false
      }
    },
    initial: VALUES,
    detail: {
      type: 'object',
      properties: { fragment: { type: 'string' }, params: { type: 'object' } },
      required: ['fragment'],
      additionalProperties: false
    },
    dismiss: {
      type: 'object',
      properties: { escape: { type: 'boolean' }, outside: { type: 'boolean' } },
      additionalProperties: false
    }
  },
  required: ['name', 'title'],
  additionalProperties: false
}

/** Result of `part.confirm@1`: the choice (`null` on cancel) and the field values. */
export const CONFIRM_RESULT_JSON_SCHEMA: IJsonSchema = {
  type: 'object',
  properties: { choice: CHOICE, values: VALUES },
  required: ['choice', 'values'],
  additionalProperties: false
}

/** Argument schemas by effect id, including router navigation. */
export const PLATFORM_EFFECT_ARGS: Readonly<Record<string, IJsonSchema>> = {
  [PlatformEffect.confirm]: CONFIRM_ARGS,
  [PlatformEffect.dialogResolve]: {
    type: 'object',
    properties: { choice: CHOICE, values: VALUES },
    required: ['choice'],
    additionalProperties: false
  },
  [PlatformEffect.invalidate]: {
    type: 'object',
    properties: { tags: { type: 'array', items: { type: 'string' } } },
    required: ['tags'],
    additionalProperties: false
  },
  [PlatformEffect.setState]: {
    type: 'object',
    properties: {
      // A dot path, or segments joined with `.` whose entries may be value references (a template
      // row writes `['dialog', 'values', { $item: 'name' }]`; references have no concatenation).
      path: {
        anyOf: [
          { type: 'string' },
          {
            type: 'array',
            minItems: 1,
            items: { anyOf: [{ type: 'string', minLength: 1 }, { type: 'object' }] }
          }
        ]
      },
      value: {}
    },
    required: ['path'],
    additionalProperties: false
  },
  // One or more operations; per-kind fields are checked by
  // `state.patch-op-shape` and at run time, because values may be references.
  [PlatformEffect.statePatch]: {
    type: 'object',
    properties: {
      ops: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: { op: { type: 'string', enum: Object.keys(PatchOp) } },
          required: ['op']
        }
      }
    },
    required: ['ops'],
    additionalProperties: false
  },
  [PlatformEffect.read]: {
    type: 'object',
    properties: { resource: { type: 'string' }, args: { type: 'object' } },
    required: ['resource'],
    additionalProperties: false
  },
  [PlatformEffect.formSubmit]: {
    type: 'object',
    properties: { state: { type: 'string' } },
    required: ['state'],
    additionalProperties: false
  },
  [PlatformEffect.formReset]: {
    type: 'object',
    properties: { state: { type: 'string' } },
    required: ['state'],
    additionalProperties: false
  },
  [PlatformEffect.hookCall]: {
    type: 'object',
    properties: {
      node: { type: 'string' },
      as: { type: 'string', pattern: '^[a-z][a-zA-Z0-9]*$' },
      action: { type: 'string', minLength: 1 },
      args: {}
    },
    required: ['as', 'action'],
    additionalProperties: false
  },
  [PlatformEffect.dispatch]: {
    type: 'object',
    properties: {
      node: { type: 'string' },
      type: { type: 'string', minLength: 1 },
      payload: {}
    },
    required: ['type'],
    additionalProperties: false
  },
  [PlatformEffect.localeSet]: {
    type: 'object',
    properties: { locale: { type: 'string' } },
    required: ['locale'],
    additionalProperties: false
  },
  [NAVIGATE_EFFECT]: {
    type: 'object',
    properties: {
      // An in-site path, or segments (strings or value references) the router percent-encodes and
      // joins with `/` under a leading `/`.
      to: {
        anyOf: [
          { type: 'string', pattern: SAFE_INTERNAL_PATH },
          {
            type: 'array',
            minItems: 1,
            items: { anyOf: [{ type: 'string', minLength: 1 }, { type: 'object' }] }
          }
        ]
      },
      replace: { type: 'boolean' },
      query: {
        type: 'object',
        properties: { next: { type: 'string', pattern: SAFE_INTERNAL_PATH } },
        additionalProperties: { type: 'string' }
      },
      // External address, mode, fragment, history state, target and window features.
      href: { type: 'string' },
      mode: { type: 'string', enum: Object.keys(NavigateMode) },
      hash: { type: 'string' },
      state: {},
      target: { type: 'string', minLength: 1 },
      window: WINDOW_FEATURES_SCHEMA,
      // `false` keeps the scroll position after an in-site navigation.
      scroll: { type: 'boolean' },
      // Route masking: the in-site location the address bar shows instead of `to`.
      mask: {
        anyOf: [
          { type: 'string', pattern: SAFE_INTERNAL_PATH },
          {
            type: 'array',
            minItems: 1,
            items: { anyOf: [{ type: 'string', minLength: 1 }, { type: 'object' }] }
          }
        ]
      }
    },
    additionalProperties: false
  },
  [WindowEffect.open]: {
    type: 'object',
    properties: {
      to: { type: 'string', pattern: SAFE_INTERNAL_PATH },
      href: { type: 'string' },
      target: { type: 'string', minLength: 1 },
      window: WINDOW_FEATURES_SCHEMA
    },
    additionalProperties: false
  },
  [WindowEffect.navigate]: {
    type: 'object',
    properties: {
      window: { type: 'string' },
      to: { type: 'string', pattern: SAFE_INTERNAL_PATH },
      href: { type: 'string' }
    },
    required: ['window'],
    additionalProperties: false
  },
  [WindowEffect.close]: {
    type: 'object',
    properties: { window: { type: 'string' } },
    required: ['window'],
    additionalProperties: false
  },
  // The boundary at `address`, else the nearest one above the dispatching node.
  [BOUNDARY_RESET_EFFECT]: {
    type: 'object',
    properties: { address: { type: 'string' } },
    additionalProperties: false
  },
  // Data submitted to the `action` of the route `to` (default: the current one).
  [SUBMIT_EFFECT]: {
    type: 'object',
    properties: {
      to: { type: 'string', pattern: SAFE_INTERNAL_PATH },
      data: {},
      method: { type: 'string', minLength: 1 }
    },
    additionalProperties: false
  }
}

/** First repeated value of `key` among the records, or `undefined`; one pass with a Set. */
function repeatedIndex(items: readonly unknown[], key: string): number | undefined {
  /** Values seen. */
  const seen = new Set<unknown>()
  for (let index = 0; index < items.length; index += 1) {
    /** Value of the key. */
    const value = isRecord(items[index])
      ? (items[index] as Record<string, unknown>)[key]
      : undefined
    if (seen.has(value)) return index
    seen.add(value)
  }
  return undefined
}

/** Checks one confirm field: `options` exactly on `select`, unique option values. */
function fieldProblem(field: Record<string, unknown>): boolean {
  /** Whether the field is a select. */
  const select = field.kind === 'select'
  if (select !== (field.options !== undefined)) return true
  return Array.isArray(field.options) && repeatedIndex(field.options, 'value') !== undefined
}

/** Cross-field checks of confirm arguments the JSON Schema subset cannot express. */
function confirmProblem(args: Record<string, unknown>): IJsonMismatch | undefined {
  /** Choices and fields lists. */
  const choices = Array.isArray(args.choices) ? args.choices : []
  const fields = (Array.isArray(args.fields) ? args.fields : []) as Record<string, unknown>[]
  /** Repeated positions. */
  const choice = repeatedIndex(choices, 'id')
  if (choice !== undefined) return { path: `choices.${choice}.id` }
  const field = repeatedIndex(fields, 'name')
  if (field !== undefined) return { path: `fields.${field}.name` }
  /** Field kinds by name. */
  const kinds = new Map<string, unknown>()
  for (let index = 0; index < fields.length; index += 1) {
    if (fieldProblem(fields[index] as Record<string, unknown>)) return { path: `fields.${index}` }
    kinds.set(String(fields[index]?.name), fields[index]?.kind ?? 'text')
  }
  // Keys other than `match` and the field names are ignored (a previous result's `values` can be
  // passed back as it is); named keys must hold a value of the field's type.
  for (const [name, value] of Object.entries(isRecord(args.initial) ? args.initial : {})) {
    if (name === 'match' && typeof value !== 'string') return { path: `initial.${name}` }
    if (kinds.has(name) && (kinds.get(name) === 'tags') !== Array.isArray(value))
      return { path: `initial.${name}` }
  }
  return undefined
}

/**
 * First problem of platform effect arguments: the effect's JSON Schema, then the confirm
 * cross-field rules (unique choice ids and field names, `options` exactly on `select`, `initial`
 * values of the field's type; other `initial` keys are ignored). Unknown ids report `{ path: ''
 * }`.
 */
export function checkPlatformEffectArgs(id: string, args: unknown): IJsonMismatch | undefined {
  /** Schema of the effect. */
  const schema = Object.hasOwn(PLATFORM_EFFECT_ARGS, id) ? PLATFORM_EFFECT_ARGS[id] : undefined
  if (schema === undefined) return { path: '' }
  /** Schema mismatch. */
  const mismatch = checkJsonValue(schema, args)
  if (mismatch !== undefined || id !== PlatformEffect.confirm) return mismatch
  return confirmProblem(args as Record<string, unknown>)
}
