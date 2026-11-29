import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IUploadResult } from '../resources/upload.ts'

/** Default 5 MB binary payload size for upload progress verification (Item 8a). */
const DEFAULT_UPLOAD_BYTES = 5 * 1024 * 1024

/** Builds a binary payload and sends it through `upload.send` with live XHR progress. */
export default defineEffect({
  run: 'runUploadDemo',
  writes: ['upload-ui'],
  resources: ['upload']
})

/** Returns true when an error represents an aborted upload request. */
function isAbortFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const code = (error as { readonly code?: unknown }).code
  return code === 'HTTP_ABORTED' || error.name === 'AbortError'
}

/** Sends a ~5 MB `Uint8Array` (or custom `{ bytes }` detail) to `/api/upload`. */
export async function runUploadDemo(ctx: IEffectContext): Promise<void> {
  /** Optional custom byte count supplied via event detail. */
  const customBytes = (ctx.detail as { readonly bytes?: unknown } | undefined)?.bytes
  /** Effective payload byte length. */
  const byteLength =
    typeof customBytes === 'number' && customBytes > 0 ? customBytes : DEFAULT_UPLOAD_BYTES
  /** Binary payload buffer transmitted by the active `http` Feature. */
  const payload = new Uint8Array(byteLength)
  ctx.stores['upload-ui'].set({
    phase: 'uploading',
    summary: `Uploading ${byteLength} bytes...`
  })
  try {
    /** Server response confirming received byte count. */
    const result = (await ctx.resources.upload.send({ body: payload })) as IUploadResult
    ctx.stores['upload-ui'].set({
      phase: 'done',
      summary: `Uploaded ${result?.bytes ?? byteLength} bytes`
    })
  } catch (error) {
    if (isAbortFailure(error)) {
      ctx.stores['upload-ui'].set({
        phase: 'aborted',
        summary: 'Upload aborted'
      })
      return
    }
    /** Human-readable failure text preserving original error message. */
    const message = error instanceof Error ? error.message : String(error)
    ctx.stores['upload-ui'].set({
      phase: 'error',
      summary: `Upload failed: ${message}`
    })
  }
}
