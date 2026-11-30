/**
 * Triggers a real project build via `POST /api/publish` (`build.enqueue` in catalog), updating
 * `ui.writeStatus` with live progress, real build result, or real error feedback.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IUiState } from '../stores/ui.ts'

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

  if (res === undefined) {
    ctx.stores.ui.update((u) => ({
      ...u,
      writeStatus: {
        phase: 'error',
        error: u.locale === 'zh' ? '无法连接构建服务' : 'Failed to reach build service'
      }
    }))
    return
  }

  const body = (await res.json().catch(() => ({}))) as {
    readonly error?: string | { readonly message?: string; readonly code?: string }
    readonly output?: { readonly id?: string; readonly buildId?: string; readonly status?: string }
  }

  if (!res.ok) {
    const isZh = ctx.stores.ui.get().locale === 'zh'
    const msg =
      res.status === 403
        ? isZh
          ? '只读项目无法发布'
          : 'Read-only project cannot be published'
        : res.status === 404
          ? isZh
            ? '当前环境暂不支持在线发布'
            : 'Publishing is not available in this environment'
          : isZh
            ? `发布失败 (${res.status})`
            : typeof body.error === 'string'
              ? body.error
              : body.error?.message ?? `Publish failed (${res.status})`
    ctx.stores.ui.update((u) => ({
      ...u,
      writeStatus: { phase: 'error', error: msg }
    }))
    return
  }

  const elapsed = Date.now() - started
  ctx.stores.ui.update((u) => ({
    ...u,
    frameKey: (u as unknown as IUiState).frameKey + 1,
    writeStatus: { phase: 'saved', lastWriteMs: elapsed }
  }))
}
