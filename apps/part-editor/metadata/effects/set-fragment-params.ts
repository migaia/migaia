/**
 * Adds or removes one parameter of the open fragment: writes the next top-level `props` map through
 * `set-unit-config` with `kind: 'fragment'`, which never touches the fragment's root, then
 * refreshes the project state.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { nextFragmentParams, type IFragmentParamsChange } from '../helpers/fragment-params.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IFragmentState } from '../stores/fragment.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'setFragmentParams',
  writes: ['project', 'ui'],
  reads: ['fragment'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Effect entry point of the fragment editor's add select and remove buttons. */
export async function setFragmentParams(
  ctx: IProjectEffectContext<'set-fragment-params'>
): Promise<void> {
  const detail = ctx.detail as IFragmentParamsChange | undefined
  /** Open fragment. */
  const fragment = ctx.stores.fragment.get() as IFragmentState
  if (detail === undefined || fragment.id === undefined) return
  const project = ctx.stores.project.get() as IProjectState
  /** Next parameters; undefined when the change names no parameter the fragment can take. */
  const props = nextFragmentParams(project.state, fragment.id, detail)
  if (props === undefined) return
  /** Result of the write. */
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-unit-config',
    payload: { kind: 'fragment', id: fragment.id, config: { props }, merge: true }
  })) as IEditCommandHttpResult
  if (!res.ok) {
    ctx.stores.ui.update((u) => ({
      ...u,
      writeStatus: {
        phase: 'error',
        error: res.error,
        lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs
      }
    }))
    return
  }
  /** Project state after the write. */
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
}
