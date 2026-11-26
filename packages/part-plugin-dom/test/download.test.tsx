import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { CoreErrorCode } from '@migaia/part-runtime'
import {
  DomErrorCode,
  DownloadFeature,
  ERROR_SOURCE,
  type IDownloadProgress,
  type IDownloadResourceContext,
  type IDownloadResult
} from '../src/index.ts'
import { mountReact, type IMountedTestRoot } from './helpers/react-mount.ts'

/** Active mounted React roots cleaned up after each test. */
const mountedRoots: IMountedTestRoot[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  while (mountedRoots.length > 0) {
    /** Most recently mounted React root handle. */
    const root = mountedRoots.pop()
    if (root !== undefined) await root.unmount()
  }
})

/** Simulated CSV resource operation emitting monotonic progress ticks before resolving CSV text. */
async function loadOrdersCsvResource(ctx?: IDownloadResourceContext): Promise<string> {
  /** Full CSV document produced by the resource operation. */
  const csv = 'id,sku,qty\n1,SKU-A,10\n2,SKU-B,25\n'
  /** Total UTF-8 byte length for incremental progress updates. */
  const total = new TextEncoder().encode(csv).byteLength
  ctx?.onProgress?.({ loaded: Math.floor(total / 3), total })
  await new Promise((resolve) => setTimeout(resolve, 10))
  ctx?.onProgress?.({ loaded: Math.floor((total * 2) / 3), total })
  await new Promise((resolve) => setTimeout(resolve, 10))
  ctx?.onProgress?.({ loaded: total, total, percent: 100 })
  return csv
}

/** Props accepted by `CsvDownloadButton`. */
type ICsvDownloadButtonProps = {
  readonly downloader: DownloadFeature
  readonly onDone: (result: IDownloadResult) => void
  readonly onError: (error: unknown) => void
  readonly onProgress: (progress: IDownloadProgress) => void
}

/** Starts the user-activated CSV resource download for `CsvDownloadButton`. */
function startCsvExport(props: ICsvDownloadButtonProps): void {
  void props.downloader
    .start({
      filename: 'orders-export.csv',
      mimeType: 'text/csv;charset=utf-8',
      requireUserActivation: true,
      resource: loadOrdersCsvResource,
      onProgress: props.onProgress
    })
    .then(props.onDone, props.onError)
}

/** Controllable async CSV resource fixture avoiding nested callbacks during abort testing. */
class DeferredCsvResource {
  /** Underlying deferred promise resolved when `release()` is called. */
  readonly #deferred = Promise.withResolvers<string>()
  /** Captured download resource context for emitting initial and late progress updates. */
  #ctx: IDownloadResourceContext | undefined

  /** Starts the resource load, emits initial 10% progress, and awaits `release()`. */
  load = (ctx?: IDownloadResourceContext): Promise<string> => {
    this.#ctx = ctx
    ctx?.onProgress?.({ loaded: 10, total: 100, percent: 10 })
    return this.#deferred.promise
  }

  /** Emits late 100% progress and resolves the underlying resource promise with `csv`. */
  release(csv: string): void {
    this.#ctx?.onProgress?.({ loaded: 100, total: 100, percent: 100 })
    this.#deferred.resolve(csv)
  }
}

/** Interactive export button exercising user-activated resource CSV download. */
function CsvDownloadButton(props: ICsvDownloadButtonProps) {
  return (
    <button type="button" data-testid="export-csv-btn" onClick={() => startCsvExport(props)}>
      Export CSV
    </button>
  )
}

describe('browser file download feature: CSV resource, progress, abort, and user activation', () => {
  it('downloads a CSV from a resource with exact filename, content, and monotonically increasing progress', async () => {
    /** Captured Blob passed to `URL.createObjectURL`. */
    let capturedBlob: Blob | undefined
    /** Captured `<a download>` filename clicked during delivery. */
    let clickedFilename: string | undefined
    /** Tracks whether the created object URL was revoked after delivery. */
    let revokedUrl: string | undefined

    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
      capturedBlob = obj as Blob
      return 'blob:test-orders-csv'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
      revokedUrl = url
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      clickedFilename = this.download
    })

    /** Isolated download feature instance. */
    const downloader = new DownloadFeature()
    /** Monotonic progress updates observed during resource download. */
    const progressTicks: IDownloadProgress[] = []
    /** Completion promise resolved once the clicked export finishes. */
    let resolveDone!: (result: IDownloadResult) => void
    let rejectDone!: (error: unknown) => void
    const donePromise = new Promise<IDownloadResult>((resolve, reject) => {
      resolveDone = resolve
      rejectDone = reject
    })

    /** Mounted export button triggered with a genuine Chromium user click. */
    const mounted = await mountReact(
      <CsvDownloadButton
        downloader={downloader}
        onDone={resolveDone}
        onError={rejectDone}
        onProgress={(p) => progressTicks.push(p)}
      />
    )
    mountedRoots.push(mounted)

    /** Real browser click activates `navigator.userActivation.isActive`. */
    const btn = mounted.container.querySelector<HTMLButtonElement>(
      '[data-testid="export-csv-btn"]'
    )!
    await userEvent.click(btn)

    /** Completed download result. */
    const result = await donePromise
    expect(result.ok).toBe(true)
    expect(result.filename).toBe('orders-export.csv')
    expect(clickedFilename).toBe('orders-export.csv')
    expect(revokedUrl).toBe('blob:test-orders-csv')
    expect(capturedBlob).toBeInstanceOf(Blob)
    expect(await capturedBlob!.text()).toBe('id,sku,qty\n1,SKU-A,10\n2,SKU-B,25\n')
    expect(downloader.getLastDownload()?.filename).toBe('orders-export.csv')
    expect(downloader.getLastDownload()?.source).toBe('resource')

    /** Progress ticks must increase monotonically up to 100%. */
    expect(progressTicks.length).toBeGreaterThanOrEqual(3)
    for (let i = 1; i < progressTicks.length; i += 1) {
      expect(progressTicks[i].loaded).toBeGreaterThanOrEqual(progressTicks[i - 1].loaded)
      expect(progressTicks[i].percent ?? 0).toBeGreaterThanOrEqual(
        progressTicks[i - 1].percent ?? 0
      )
    }
    expect(progressTicks[progressTicks.length - 1].percent).toBe(100)
  })

  it('produces no file and stops progress when aborted mid-flight', async () => {
    /** Spies verifying no object URL or anchor download fires after abort. */
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL')
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    /** Isolated download feature instance. */
    const downloader = new DownloadFeature()
    downloader.resetLastDownload()

    /** Abort controller cancelling the pending resource download. */
    const controller = new AbortController()
    /** Captured progress callbacks after abort check. */
    const progressTicks: IDownloadProgress[] = []
    /** Controllable deferred resource allowing mid-flight abort before resolution. */
    const deferredResource = new DeferredCsvResource()
    const pendingDownload = downloader.start({
      filename: 'aborted.csv',
      mimeType: 'text/csv;charset=utf-8',
      signal: controller.signal,
      onProgress: (p) => progressTicks.push(p),
      resource: deferredResource.load
    })

    expect(progressTicks).toHaveLength(1)
    controller.abort('user-cancelled')

    /** Caught abort rejection. */
    let caught: unknown
    try {
      await pendingDownload
    } catch (error) {
      caught = error
    }
    expect((caught as { readonly code?: string })?.code).toBe(CoreErrorCode.HTTP_ABORTED)

    /**
     * Even if the underlying resource later resolves, no file is created and no late progress
     * fires.
     */
    deferredResource.release('id\n1\n')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(createUrlSpy).not.toHaveBeenCalled()
    expect(anchorClickSpy).not.toHaveBeenCalled()
    expect(downloader.getLastDownload()).toBeUndefined()
    expect(progressTicks).toHaveLength(1)
  })

  it('rejects with WINDOW_BLOCKED (reason: activation) when invoked without user activation', async () => {
    /** Spies verifying no object URL or anchor click runs when activation is absent. */
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL')
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    /** Isolated download feature instance. */
    const downloader = new DownloadFeature()
    downloader.resetLastDownload()

    /** Programmatic call outside user activation rejects per activation contract. */
    let caught: unknown
    try {
      await downloader.start({
        filename: 'blocked.csv',
        data: 'id\n1\n',
        mimeType: 'text/csv;charset=utf-8',
        requireUserActivation: true,
        userActivation: false
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(Error)
    /** Coded error proving activation block metadata. */
    const domError = caught as {
      readonly source?: string
      readonly code?: string
      readonly reason?: string
      readonly detail?: { readonly reason?: string }
    }
    expect(domError.source).toBe(ERROR_SOURCE)
    expect(domError.code).toBe(DomErrorCode.WINDOW_BLOCKED)
    expect(domError.reason).toBe('activation')
    expect(domError.detail?.reason).toBe('activation')
    expect(createUrlSpy).not.toHaveBeenCalled()
    expect(anchorClickSpy).not.toHaveBeenCalled()
    expect(downloader.getLastDownload()).toBeUndefined()
  })
})
