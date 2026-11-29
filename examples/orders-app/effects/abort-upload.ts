import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Aborts any in-flight upload immediately so no further progress events arrive. */
export default defineEffect({
  run: 'abortUpload',
  writes: ['upload-ui'],
  resources: ['upload']
})

/** Cancels the active upload resource operation and updates UI status. */
export async function abortUpload(ctx: IEffectContext): Promise<void> {
  await ctx.resources.upload.abort()
  ctx.stores['upload-ui'].set({
    phase: 'aborted',
    summary: 'Upload aborted'
  })
}
