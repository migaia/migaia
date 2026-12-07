/**
 * Layer extras fields of a node: the values the inspector shows for its motion, hook, form,
 * visibility, list template and end-user agent layers, read from the node, with the draft typed for
 * that node laid over them.
 */
import { defineHelper } from '@migaia/part-host'
import { PAGE_SETTINGS_NONE } from '@migaia/part-plugin-studio'
import type { INode } from '../types.ts'
import { describeText } from './agent-layer.ts'
import { conditionText, DERIVE_PREFIX } from './condition-text.ts'

/** Value of one layer extras field: typed text, or the state of a switch. */
export type IExtrasValue = string | boolean

/** Layer extras field values keyed by field name. */
export type IExtrasFields = Readonly<Record<string, IExtrasValue>>

/** Trimmed text of field `name`; empty for a switch or a missing field. */
export function fieldText(fields: IExtrasFields, name: string): string {
  /** Stored value. */
  const value = fields[name]
  return typeof value === 'string' ? value.trim() : ''
}

/** Field defaults: a motion lasts 180 ms, a hook runs every 1000 ms. */
export const EXTRAS_DEFAULTS = {
  motionDuration: '180',
  hookInterval: '1000'
} as const

/**
 * Engine choice for a form without an `engine`: the built-in form runtime. Applying it writes no
 * engine, so a generated or agent-written form keeps the runtime its branches need.
 */
export const FORM_ENGINE_BUILTIN = 'builtin'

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

/** Fields shown by each branch of a form, keyed by branch name. */
type IFormBranches = Readonly<Record<string, readonly string[]>>

/** Text of `branches` as typed: `branch: field, field; branch:`. */
function branchesText(branches: IFormBranches | undefined): string {
  return Object.entries(branches ?? {})
    .map(([branch, names]) => `${branch}:${names.length > 0 ? ` ${names.join(', ')}` : ''}`)
    .join('; ')
}

/** Discriminator and branch fields of `node` as the inspector shows them. */
export function formSwitchFields(node: INode): IExtrasFields {
  /** Stored discriminator. */
  const discriminator = node.form?.discriminator
  return {
    formDiscriminator: typeof discriminator === 'string' ? discriminator : '',
    formBranches: branchesText(node.form?.branches as IFormBranches | undefined)
  }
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
    formEngine: typeof node.form?.engine === 'string' ? node.form.engine : FORM_ENGINE_BUILTIN,
    formLeavePrompt: node.form?.leavePrompt !== undefined && node.form.leavePrompt !== false,
    ...formSwitchFields(node),
    whenStore: bindingSource(node.when),
    whenField: bindingSelect(node.when),
    whenExpr: bindingSource(node.when) === '' ? (conditionText(node.when) ?? '') : '',
    tplRowSubscribe: node.template?.rowSubscribe === true,
    contextId: node.context ?? PAGE_SETTINGS_NONE,
    agentEvents: (node.agent?.events ?? []).join(', '),
    agentDescribe: describeText(node.agent?.describe)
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
