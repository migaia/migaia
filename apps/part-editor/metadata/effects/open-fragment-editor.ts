/** Opens a fragment from the fragments list in the fragment editor tab of the right rail. */
import { defineEffect } from '@migaia/part-host'
import type { IStudioFragmentOpenDetail } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

export default defineEffect({
  run: 'openFragmentEditor',
  writes: ['fragment', 'ui'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Effect entry point for the `open` event of `studio:fragments-list`. */
export async function openFragmentEditor(
  ctx: IProjectEffectContext<'open-fragment-editor'>
): Promise<void> {
  const detail = ctx.detail as IStudioFragmentOpenDetail | undefined
  if (!detail?.fragmentId) return
  ctx.stores.fragment.update(() => ({ id: detail.fragmentId }))
  ctx.stores.ui.update((u) => ({ ...u, tab: 'fragment' }))
}
