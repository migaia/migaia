/**
 * Writes a text argument of an event-chain step (a dialog title, a toast message, ...) as a message
 * through `set-i18n-text` with a step target, as one undo step. The step form emits the event, the
 * path from the chain to the step and the zh/en pair.
 */
import { defineEffect } from '@migaia/part-host'
import type { IStepTextDetail } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { executeI18nTextCommit } from './apply-i18n-text.ts'

export default defineEffect({
  run: 'applyStepText',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Effect entry point for the `text` event of `studio:event-chain-row`. */
export async function applyStepText(ctx: IProjectEffectContext<'apply-step-text'>): Promise<void> {
  const detail = ctx.detail as IStepTextDetail | undefined
  if (!detail?.event || !detail.name) return
  await executeI18nTextCommit(ctx, {
    kind: 'step',
    name: detail.name,
    event: detail.event,
    path: detail.path,
    zh: detail.zh,
    en: detail.en
  })
}
