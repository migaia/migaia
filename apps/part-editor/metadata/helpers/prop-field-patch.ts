/**
 * Patches the inspector sends that metadata cannot shape itself: a binding picked by its select
 * key, a source chosen in the binding picker, a list item key, the text typed into a number input,
 * and a typed column header. `normalizePropFieldPatch` turns them into the node patches
 * `patch-node` applies.
 */
import { defineHelper } from '@migaia/part-host'
import type { IBindingPickerMode } from '../stores/ui.ts'
import { columnHeaderPatch, type IColumnHeaderEdit } from './column-header-patch.ts'
import { columnLabelPatch, type IColumnLabelEdit } from './column-label.ts'
import type { IBinding, INode, INodePatch } from '../types.ts'
import { LITERAL } from './selection-rows.ts'

/** Prop row patches carried in metadata form. */
export type IPropFieldPatch =
  | IColumnLabelEdit
  | {
      /** Binds prop `name` to the source whose select key is `key`; the fixed value unbinds it. */
      readonly op: 'bind-key'
      readonly name: string
      readonly key: string
    }
  | {
      /**
       * Sets number prop `name` from the typed `text`; empty text sets 0, as the input did, and
       * text that is not a number yet (a lone `-`) writes nothing.
       */
      readonly op: 'prop-number'
      readonly name: string
      readonly text: string
    }
  | {
      /**
       * Source chosen in the binding picker: `prop` mode binds prop `name`; `rows` mode sets the
       * list template source over `template` (JSON of the stored template) with `itemKey`. A
       * disabled row writes nothing.
       */
      readonly op: 'pick-source'
      readonly mode: IBindingPickerMode
      readonly name: string
      readonly key: string
      readonly itemKey: string
      readonly template: string
      readonly disabled: boolean
    }
  | IColumnHeaderEdit
  | {
      /** Item key `key` of the list template stored as JSON `template`. */
      readonly op: 'template-item-key'
      readonly key: string
      readonly template: string
    }

/** Node patch of a source chosen in the binding picker; undefined for a disabled row. */
function pickSourcePatch(
  patch: Extract<IPropFieldPatch, { readonly op: 'pick-source' }>
): INodePatch | undefined {
  if (patch.disabled || patch.key === '') return undefined
  /** Chosen binding. */
  const binding = JSON.parse(patch.key) as IBinding
  if (patch.mode === 'prop') return { op: 'bind', name: patch.name, binding, immediate: true }
  return {
    op: 'template',
    value: {
      ...(JSON.parse(patch.template || '{}') as INode['template']),
      rows: binding,
      itemKey: patch.itemKey
    } as INode['template'],
    immediate: true
  }
}

/**
 * Returns the node patch for `patch`, undefined when it writes nothing; any other patch comes back
 * unchanged.
 */
export function normalizePropFieldPatch(
  patch: INodePatch | IPropFieldPatch
): INodePatch | undefined {
  if (patch.op === 'bind-key') {
    return {
      op: 'bind',
      name: patch.name,
      binding: patch.key === LITERAL ? undefined : (JSON.parse(patch.key) as IBinding),
      immediate: true
    }
  }
  if (patch.op === 'pick-source') return pickSourcePatch(patch)
  if (patch.op === 'column-header') return columnHeaderPatch(patch)
  if (patch.op === 'column-label') return columnLabelPatch(patch)
  if (patch.op === 'template-item-key')
    return {
      op: 'template',
      value: {
        ...(JSON.parse(patch.template) as INode['template']),
        itemKey: patch.key
      } as INode['template'],
      immediate: true
    }
  if (patch.op === 'prop-number') {
    /** Typed number. */
    const value = Number(patch.text)
    return Number.isFinite(value) ? { op: 'prop', name: patch.name, value } : undefined
  }
  return patch
}

export default defineHelper({})
