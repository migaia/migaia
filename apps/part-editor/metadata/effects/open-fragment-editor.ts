/** Opens a fragment from the fragments list in the fragment editor tab of the right rail. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

/** Fragment the fragments list opened. */
type IFragmentOpenDetail = { readonly fragmentId?: string }

export default defineEffect({
  run: 'openFragmentEditor',
  writes: ['fragment', 'ui'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Effect entry point of a fragments list entry. */
export async function openFragmentEditor(
  ctx: IProjectEffectContext<'open-fragment-editor'>
): Promise<void> {
  const detail = ctx.detail as IFragmentOpenDetail | undefined
  if (!detail?.fragmentId) return
  ctx.stores.fragment.update(() => ({ id: detail.fragmentId }))
  ctx.stores.ui.update((u) => ({ ...u, tab: 'fragment' }))
}
