/**
 * Triggers a real project build via `POST /api/publish` (`build.enqueue` in catalog), updating
 * `ui.writeStatus` with live progress, real build result, or localized error feedback from
 * `studioMessages` (zero inline locale ternaries).
 */
import { readTsFailure } from '@migaia/part-contract'
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { withToast } from '../helpers/editor-toast.ts'
import { studioMessages } from '../messages/studio.ts'

export default defineEffect({
  run: 'publishBuild',
  writes: ['ui'],
  input: 'studio-void',
  result: 'studio-void'
})

/** Enqueues a real staging build for the active project and reports status cleanly. */
export async function publishBuild(ctx: IProjectEffectContext<'publish-build'>): Promise<void> {
  if (typeof fetch !== 'function') return
  const started = Date.now()
  ctx.stores.ui.update((u) => ({
    ...u,
    writeStatus: { phase: 'writing' }
  }))

  const res = await fetch('/api/publish', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ env: 'staging' })
  }).catch(() => undefined)

  const locale = normalizeUiLocale(ctx.stores.ui.get().locale)
  const catalog = studioMessages[locale]

  if (res === undefined) {
    ctx.stores.ui.update((u) =>
      withToast(
        { ...u, writeStatus: { phase: 'error', error: catalog.publishReachError } },
        'danger',
        catalog.publishReachError
      )
    )
    return
  }

  const body = (await res.json().catch(() => ({}))) as {
    readonly error?: string | { readonly message?: string; readonly code?: string }
  }

  if (!res.ok) {
    /**
     * Service fallback message: `TS-Error-Message` first, then the body. Shown only when the status
     * has no editor text.
     */
    const fallbackDetail =
      readTsFailure(res.headers)?.message ||
      (typeof body.error === 'string' ? body.error : (body.error?.message ?? ''))
    const msg =
      res.status === 403
        ? catalog.publishReadOnlyError
        : res.status === 404
          ? catalog.publishUnavailableError
          : `${catalog.publishFailedPrefix} (${res.status})${fallbackDetail ? `: ${fallbackDetail}` : ''}`
    ctx.stores.ui.update((u) =>
      withToast({ ...u, writeStatus: { phase: 'error', error: msg } }, 'danger', msg)
    )
    return
  }

  const elapsed = Date.now() - started
  ctx.stores.ui.update((u) =>
    withToast(
      { ...u, writeStatus: { phase: 'saved', lastWriteMs: elapsed } },
      'ok',
      catalog.publishQueued
    )
  )
}
