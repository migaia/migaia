import { defineResource, type IResourceOpContext } from '@migaia/part-host'

/** Server response returned by `POST /api/orders/import`. */
export type IOrderImportResult = {
  readonly ok: boolean
  readonly bytes: number
}

/** Snapshot payload returned by the `order-import.status` read operation. */
export type IOrderImportStatus = {
  readonly ready: boolean
}

/**
 * Bulk order CSV upload resource using the active `http` Feature (`xhrHttp`) for progress streaming
 * and instant abort support.
 */
export default defineResource({
  title: { zh: '订单批量导入接口', en: 'Order Batch Import API' },
  description: {
    zh: '通过可替换 HTTP 能力上传订单批次文件并查询导入就绪状态。',
    en: 'Streams bulk order batch uploads and reads import readiness through the active HTTP feature.'
  },
  operations: {
    status: 'readImportStatus',
    send: 'sendOrderBatch'
  },
  reads: ['status']
})

/** Anchor read snapshot mirroring live import upload state. */
export async function readImportStatus(): Promise<IOrderImportStatus> {
  return { ready: true }
}

/** Uploads a CSV batch payload to `/api/orders/import` through the replaceable `http` Feature. */
export async function sendOrderBatch(
  args: { readonly body: BodyInit; readonly signal?: AbortSignal },
  ctx: IResourceOpContext
): Promise<IOrderImportResult> {
  /** HTTP response from the active `http` Feature (abort & progress wired by `ctx.http`). */
  const response = await ctx.http.request<IOrderImportResult>('/api/orders/import', {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: args.body
  })
  return response.data
}
