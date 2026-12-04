/**
 * Layer extras fields of a node: the values the inspector shows for its motion, hook, form,
 * visibility and list template layers, read from the node, with the draft typed for that node laid
 * over them.
 */
import { defineHelper } from '@migaia/part-host'
import type { INode } from '../types.ts'

/** Value of one layer extras field: typed text, or the state of a switch. */
export type IExtrasValue = string | boolean

/** Layer extras field values keyed by field name. */
export type IExtrasFields = Readonly<Record<string, IExtrasValue>>

/** Field defaults: a motion lasts 180 ms, a hook runs every 1000 ms, rows key by `id`. */
export const EXTRAS_DEFAULTS = {
  motionDuration: '180',
  hookInterval: '1000',
  tplItemKey: 'id'
} as const

/** Prefix that marks a derive binding typed into a store field. */
export const DERIVE_PREFIX = 'derive:'

/** Motion presets the inspector offers; `none` clears the motion. */
export const MOTION_PRESETS = ['none', 'fade', 'slide', 'scale'] as const

/** Text of a binding as typed into a store field: a store id, or a prefixed derive id. */
function bindingSource(binding: unknown): string {
  if (binding === null || typeof binding !== 'object') return ''
  /** Binding fields. */
  const record = binding as Readonly<Record<string, unknown>>
  if (typeof record.store === 'string') return record.store
  if (typeof record.derive === 'string') return `${DERIVE_PREFIX}${record.derive}`
  return ''
}

/** Selected field of a binding, or an empty text. */
function bindingSelect(binding: unknown): string {
  if (binding === null || typeof binding !== 'object') return ''
  /** Selected field. */
  const select = (binding as Readonly<Record<string, unknown>>).select
  return typeof select === 'string' ? select : ''
}

/** Preset of `motion`, `none` for a missing or unknown one. */
function motionPreset(motion: INode['motion']): string {
  /** Stored preset. */
  const preset = motion?.preset
  return MOTION_PRESETS.includes(preset as never) ? (preset as string) : 'none'
}

/**
 * Field values of `node`. The hook fields start empty: they add one hook (or set the interval of
 * the stored hook of that name) rather than list the stored ones.
 */
export function nodeExtrasFields(node: INode): IExtrasFields {
  /** Stored motion duration. */
  const duration = node.motion?.duration
  return {
    motionPreset: motionPreset(node.motion),
    motionDuration:
      typeof duration === 'number' ? String(duration) : EXTRAS_DEFAULTS.motionDuration,
    hookName: '',
    hookInterval: EXTRAS_DEFAULTS.hookInterval,
    formModel: typeof node.form?.model === 'string' ? node.form.model : '',
    formEngine: node.form?.engine === 'mini' ? 'mini' : 'rhf',
    formLeavePrompt: node.form?.leavePrompt !== undefined && node.form.leavePrompt !== false,
    whenStore: bindingSource(node.when),
    whenField: bindingSelect(node.when),
    tplStore: bindingSource(node.template?.rows),
    tplField: bindingSelect(node.template?.rows),
    tplItemKey: node.template?.itemKey ?? EXTRAS_DEFAULTS.tplItemKey,
    tplRowSubscribe: node.template?.rowSubscribe === true
  }
}

/** Field values of `node` with the fields of `draft` over them when the draft belongs to it. */
export function shownExtrasFields(
  node: INode,
  draft: { readonly nodeId: string; readonly fields: IExtrasFields }
): IExtrasFields {
  /** Values read from the node. */
  const stored = nodeExtrasFields(node)
  return draft.nodeId === node.id ? { ...stored, ...draft.fields } : stored
}

export default defineHelper({})
