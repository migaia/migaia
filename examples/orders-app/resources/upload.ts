import { defineResource, type IResourceOpContext } from '@migaia/part-host'

/** Server response returned by `POST /api/upload`. */
export type IUploadResult = {
  readonly ok: boolean
  readonly bytes: number
}

/** Snapshot payload returned by the `upload.status` read operation. */
export type IUploadStatus = {
  readonly ready: boolean
}

/**
 * Binary upload resource: `send` posts to `/api/upload` through the active `http` Feature
 * (`xhrHttp` via `part.config.ts`) so upload progress streams onto `upload.status`.
 */
export default defineResource({
  operations: {
    status: 'readUploadStatus',
    send: 'sendUploadPayload'
  },
  reads: ['status']
})

/** Anchor read snapshot that mirrors live upload progress while `send` runs. */
export async function readUploadStatus(): Promise<IUploadStatus> {
  return { ready: true }
}

/** Uploads a binary payload to `/api/upload` via the operation context's replaceable `http` Feature. */
export async function sendUploadPayload(
  args: { readonly body: BodyInit; readonly signal?: AbortSignal },
  ctx: IResourceOpContext
): Promise<IUploadResult> {
  /** HTTP response from the active `http` Feature (progress and abort wired by `ctx.http`). */
  const response = await ctx.http.request<IUploadResult>('/api/upload', {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: args.body
  })
  return response.data
}
