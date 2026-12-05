/**
 * Opens, searches and closes the binding picker. Opening names what the picker writes: a prop of
 * the selected node, or the source of its list template.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IBindingPickerMode, IUiState } from '../stores/ui.ts'

/** Picker action sent by the inspector. */
type IPickerAction =
  | { readonly op: 'open'; readonly mode: IBindingPickerMode; readonly prop?: string }
  | { readonly op: 'search'; readonly text: string }
  | { readonly op: 'close'; readonly keep?: boolean }

export default defineEffect({
  run: 'bindingPicker',
  reads: ['draft'],
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Picker state after `action`, opened on node `nodeId`; the state itself for an unknown action, and
 * for a close with `keep` (sent after a disabled row, which writes nothing and leaves the picker
 * open).
 */
function nextPicker(
  picker: IUiState['bindingPicker'],
  action: IPickerAction | undefined,
  nodeId: string
): IUiState['bindingPicker'] {
  if (action?.op === 'open')
    return { open: true, mode: action.mode, prop: action.prop ?? '', search: '', nodeId }
  if (action?.op === 'search') return { ...picker, search: action.text }
  if (action?.op === 'close' && action.keep !== true) return { ...picker, open: false, search: '' }
  return picker
}

/** Applies one picker action to `ui.bindingPicker`. */
export async function bindingPicker(ctx: IProjectEffectContext<'binding-picker'>): Promise<void> {
  /** Action sent by the inspector. */
  const action = ctx.detail as IPickerAction | undefined
  /** Node selected when the action runs. */
  const nodeId = (ctx.stores.draft.get() as IDraftState).selected ?? ''
  ctx.stores.ui.update((u) => ({
    ...u,
    bindingPicker: nextPicker((u as unknown as IUiState).bindingPicker, action, nodeId)
  }))
}
