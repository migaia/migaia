/**
 * Adds an event chain row for the selected node from the event adder. The row starts empty; the
 * chain is written to the node with its first step through the event chain row, like any chain.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'addEvent',
  reads: ['draft'],
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Shows an empty chain row for `detail.event` on the selected node. */
export function addEvent(ctx: IProjectEffectContext<'add-event'>): void {
  /** Event picked in the adder. */
  const event = (ctx.detail as { readonly event?: string } | undefined)?.event ?? ''
  const draft = ctx.stores.draft.get() as IDraftState
  if (event === '' || draft.selected === undefined) return
  /** Row key of the event on the selected node. */
  const key = `${draft.selected}:${event}`
  ctx.stores.ui.update((u) => {
    /** Rows added so far. */
    const added = (u as unknown as IUiState).addedEvents
    return added.includes(key) ? u : { ...u, addedEvents: [...added, key] }
  })
}
