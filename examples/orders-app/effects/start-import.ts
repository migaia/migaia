import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IOrderImportResult } from '../resources/order-import.ts'

/** Default batch payload size (256 KB) for streaming upload progress. */
const DEFAULT_BATCH_BYTES = 256 * 1024

/** Returns true when an error represents a cancelled upload request. */
function isAbortFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const code = (error as { readonly code?: unknown }).code
  return code === 'HTTP_ABORTED' || error.name === 'AbortError'
}

/** Starts a bulk order CSV upload through `order-import.send`. */
export async function startOrderImport(ctx: IEffectContext): Promise<void> {
  const customBytes = (ctx.detail as { readonly bytes?: unknown } | undefined)?.bytes
  const byteLength =
    typeof customBytes === 'number' && customBytes > 0 ? customBytes : DEFAULT_BATCH_BYTES
  const payload = new Uint8Array(byteLength)
  ctx.stores['import-state'].set({
    phase: 'uploading',
    summary: `${byteLength} B`
  })
  try {
    const result = (await ctx.resources['order-import'].send({
      body: payload
    })) as IOrderImportResult
    ctx.stores['import-state'].set({
      phase: 'done',
      summary: `${result?.bytes ?? byteLength} B`
    })
  } catch (error) {
    if (isAbortFailure(error)) {
      ctx.stores['import-state'].set({ phase: 'aborted', summary: 'aborted' })
      return
    }
    const message = error instanceof Error ? error.message : String(error)
    ctx.stores['import-state'].set({ phase: 'error', summary: message })
  }
}

export default defineEffect({
  title: { zh: '启动批量导入', en: 'Start Bulk Import' },
  description: {
    zh: '发起订单批次流式上传并实时更新上传阶段与结果。',
    en: 'Starts a streaming order batch upload and updates progress, completion, or abort state.'
  },
  run: 'startOrderImport',
  writes: ['import-state'],
  resources: ['order-import']
})
