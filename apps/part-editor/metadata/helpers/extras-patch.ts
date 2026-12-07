/**
 * Node patch of one applied layer extras section, built from the shown field values; the parts of a
 * layer the inspector does not edit (form discriminator, virtual list settings) are kept.
 */
import { defineHelper } from '@migaia/part-host'
import type { IBinding, INode, INodePatch } from '../types.ts'
import { agentValue } from './agent-layer.ts'
import { DERIVE_PREFIX, EXTRAS_DEFAULTS, type IExtrasFields } from './extras-fields.ts'
import type { ExtrasSection } from './extras-apply.ts'

/** Node patch of one layer extras section. */
export type IExtrasPatch = Extract<INodePatch, { readonly op: ExtrasSection }>

/** Trimmed text of field `name`. */
function text(fields: IExtrasFields, name: string): string {
  /** Stored value. */
  const value = fields[name]
  return typeof value === 'string' ? value.trim() : ''
}

/** Number typed into field `name`, or `fallback` when it is not a positive number. */
function count(fields: IExtrasFields, name: string, fallback: number): number {
  /** Parsed number. */
  const value = Number(text(fields, name))
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/** Binding typed as a source and a field; undefined while either is blank. */
function typedBinding(source: string, select: string): IBinding | undefined {
  if (source === '' || select === '') return undefined
  return source.startsWith(DERIVE_PREFIX)
    ? { derive: source.slice(DERIVE_PREFIX.length), select }
    : { store: source, select }
}

/** Form layer of `fields` over the stored one; undefined for a blank model. */
function formValue(fields: IExtrasFields, node: INode): Record<string, unknown> | undefined {
  /** Model id. */
  const model = text(fields, 'formModel')
  if (model === '') return undefined
  const { leavePrompt, ...rest } = node.form ?? {}
  /** Leave prompt kept: the stored one while it is on, else `true`. */
  const prompt = leavePrompt !== undefined && leavePrompt !== false ? leavePrompt : true
  return {
    ...rest,
    model,
    engine: text(fields, 'formEngine') === 'mini' ? 'mini' : 'rhf',
    ...(fields.formLeavePrompt === true ? { leavePrompt: prompt } : {})
  }
}

/**
 * Template layer with the row subscription of `fields` over the stored one; undefined while the
 * node has no list template (its source is chosen in the data section).
 */
function templateValue(fields: IExtrasFields, node: INode): INode['template'] {
  if (node.template === undefined) return undefined
  return { ...node.template, rowSubscribe: fields.tplRowSubscribe === true }
}

/** Value written by `section`: undefined removes the layer. */
function sectionValue(section: ExtrasSection, fields: IExtrasFields, node: INode): unknown {
  if (section === 'motion') {
    /** Preset chosen. */
    const preset = text(fields, 'motionPreset')
    return preset === '' || preset === 'none'
      ? undefined
      : {
          ...node.motion,
          preset,
          duration: count(fields, 'motionDuration', Number(EXTRAS_DEFAULTS.motionDuration))
        }
  }
  if (section === 'hooks') {
    /** Hook id. */
    const use = text(fields, 'hookName')
    if (use === '') return undefined
    /** Stored hooks other than the one typed, which replaces its namesake. */
    const kept = (node.hooks ?? []).filter((hook) => hook.use !== use)
    return [
      ...kept,
      { use, ms: count(fields, 'hookInterval', Number(EXTRAS_DEFAULTS.hookInterval)) }
    ]
  }
  if (section === 'form') return formValue(fields, node)
  if (section === 'when') return typedBinding(text(fields, 'whenStore'), text(fields, 'whenField'))
  if (section === 'agent')
    return agentValue(text(fields, 'agentEvents'), text(fields, 'agentDescribe'))
  return templateValue(fields, node)
}

/** Node patch applying `section` of `node` from the shown field values `fields`. */
export function extrasPatch(
  section: ExtrasSection,
  fields: IExtrasFields,
  node: INode
): IExtrasPatch {
  return {
    op: section,
    value: sectionValue(section, fields, node),
    immediate: true
  } as IExtrasPatch
}

export default defineHelper({})
