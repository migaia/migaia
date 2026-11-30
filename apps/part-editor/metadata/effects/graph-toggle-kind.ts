/** Toggles one unit kind filter chip in `ui.graphKinds`. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

export default defineEffect({
  run: 'graphToggleKind',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Adds or removes `detail.kind` from `ui.graphKinds`. */
export async function graphToggleKind(
  ctx: IProjectEffectContext<'graph-toggle-kind'>
): Promise<void> {
  const raw = ctx.detail as { readonly kind?: unknown } | undefined
  const kind = typeof raw?.kind === 'string' ? raw.kind : ''
  if (!kind) return
  ctx.stores.ui.update((u) => {
    const current = (u.graphKinds as readonly string[] | undefined) ?? []
    const exists = current.includes(kind)
    return {
      ...u,
      graphKinds: exists ? current.filter((k) => k !== kind) : [...current, kind]
    }
  })
}
