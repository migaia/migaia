/**
 * Dev-server resource unit (`defineResource`): models EVERY studio HTTP operation (`listProjects`,
 * `getState`, `writePage`, `writeStore`, `getNodeCode`, `openSource`) with explicit `project`
 * arguments and per-project `DraftWriter` single-flight coalescing. ZERO module-level `let` targets
 * or listener globals.
 */
import { defineResource, type IResourceOpContext } from '@migaia/part-host'
import { DraftWriter, type IDraftWriteStatus } from '@migaia/part-plugin-studio'
import { partApiUrl } from '../helpers/api-origin.ts'
import type { IPage, IProjectsResponse, IState, IWritePageResult } from '../types.ts'
import type { IPresetRenderedFile, IPresetSpec } from '../types-ext.ts'

/** Per-project write queue slot wrapping one `DraftWriter<IPage>` and its pending callers. */
class ProjectWriteSlot {
  /** Target project id (`<org>/<name>`). */
  readonly #projectId: string
  /** Underlying debounced single-flight writer from `framework/studio/`. */
  readonly #writer: DraftWriter<IPage>
  /** Pending promise resolvers waiting for the current coalesced write cycle. */
  #waiters: ((result: IWritePageResult) => void)[] = []
  /** Most recent status reported by `DraftWriter`. */
  #lastStatus: IDraftWriteStatus = { phase: 'idle' }

  /** Creates a single-flight debounced page writer bound to `projectId`. */
  constructor(projectId: string) {
    this.#projectId = projectId
    this.#writer = new DraftWriter<IPage>({
      debounceMs: 120,
      urlFor: (page) =>
        partApiUrl(
          `/__part/page/${encodeURIComponent(page.id)}?project=${encodeURIComponent(this.#projectId)}${this.#baseQuery()}`
        ),
      onStatus: this.#handleStatus,
      onWritten: this.#handleWritten,
      /**
       * Wrapper prevents `this.#fetchImpl(...)` from throwing `Illegal invocation` on browser
       * `window.fetch`.
       */
      fetchImpl: ((
        input: Parameters<typeof globalThis.fetch>[0],
        init?: Parameters<typeof globalThis.fetch>[1]
      ) => globalThis.fetch(input, init)) as typeof globalThis.fetch
    })
  }

  /** Tracks `DraftWriter` status transitions and resolves waiters on transport exceptions. */
  #handleStatus = (status: IDraftWriteStatus): void => {
    this.#lastStatus = status
    if (status.phase === 'error' && status.lastWriteMs === undefined) {
      this.#resolveWaiters({ ok: false, error: status.error })
    }
  }

  /** Resolves all pending waiters once a disk write finishes. */
  #handleWritten = (ok: boolean): void => {
    this.#resolveWaiters({
      ok,
      lastWriteMs: this.#lastStatus.lastWriteMs,
      error: ok ? undefined : this.#lastStatus.error
    })
  }

  /** Flushes and notifies all accumulated promise resolvers. */
  #resolveWaiters(result: IWritePageResult): void {
    /** Snapshot of waiters to notify for this completed cycle. */
    const list = this.#waiters
    this.#waiters = []
    for (const resolve of list) resolve(result)
  }

  /**
   * Catalog revision the open page was loaded at; page writes name it so the server can refuse one
   * based on a page another author changed since. Unset before the first load and in local dev.
   */
  base: number | undefined

  /** `&base=<rev>` for page write URLs, empty while no revision is known. */
  #baseQuery(): string {
    return this.base === undefined ? '' : `&base=${this.base}`
  }

  /** True while a page write is scheduled or in flight (its callers still wait). */
  get writing(): boolean {
    return this.#waiters.length > 0
  }

  /** Enqueues a debounced or immediate page write, resolving superseded waiters as coalesced. */
  write(page: IPage, immediate: boolean): Promise<IWritePageResult> {
    if (this.#waiters.length > 0) {
      this.#resolveWaiters({ ok: true, coalesced: true })
    }
    return new Promise<IWritePageResult>((resolve) => {
      this.#waiters.push(resolve)
      if (immediate) this.#writer.flush(page)
      else this.#writer.schedule(page)
    })
  }
}

/** Registry mapping each `<org>/<name>` project id to its own `ProjectWriteSlot`. */
class ProjectWriterPool {
  /** Per-project write slots keyed by project id. */
  readonly #slots = new Map<string, ProjectWriteSlot>()

  /** Write slot of `projectId`, created on first use. */
  slot(projectId: string): ProjectWriteSlot {
    /** Existing write slot. */
    let slot = this.#slots.get(projectId)
    if (slot === undefined) {
      slot = new ProjectWriteSlot(projectId)
      this.#slots.set(projectId, slot)
    }
    return slot
  }

  /** Dispatches a serialized page write for `projectId`. */
  write(projectId: string, page: IPage, immediate: boolean): Promise<IWritePageResult> {
    return this.slot(projectId).write(page, immediate)
  }

  /** True while a page write of `projectId` is scheduled or in flight. */
  writing(projectId: string): boolean {
    return this.#slots.get(projectId)?.writing === true
  }
}

/** Stateless pool allocating one `DraftWriter` slot per opened project id. */
const writerPool = new ProjectWriterPool()

/** Lists all projects discovered by the dev server (`GET /__part/projects`). */
export async function listProjects(
  _args: unknown,
  opCtx: IResourceOpContext
): Promise<IProjectsResponse> {
  const res = await opCtx.http.request<IProjectsResponse>(partApiUrl('/__part/projects'), {
    signal: opCtx.signal
  })
  return res.data
}

/** Fetches scanned project state, graph, units, pages, and store shapes (`GET /__part/state`). */
export async function getState(
  args: { readonly project: string },
  opCtx: IResourceOpContext
): Promise<IState> {
  const url = partApiUrl(`/__part/state?project=${encodeURIComponent(args.project)}`)
  const res = await opCtx.http.request<IState>(url, { signal: opCtx.signal })
  /** Write slot of the project. */
  const slot = writerPool.slot(args.project)
  // The first state is the one the editor opens its page from; later loads move the base only
  // through `adoptRevision`, where the open page is reloaded too.
  if (slot.base === undefined && typeof res.data.rev === 'number') slot.base = res.data.rev
  return res.data
}

/** Revision page writes of `args.project` are based on (`rev` absent before the first load). */
export async function adoptedRevision(args: {
  readonly project: string
}): Promise<{ readonly rev?: number }> {
  return { rev: writerPool.slot(args.project).base }
}

/** Makes `args.rev` the base of later page writes, once the open page was reloaded at it. */
export async function adoptRevision(args: {
  readonly project: string
  readonly rev: number
}): Promise<void> {
  writerPool.slot(args.project).base = args.rev
}

/**
 * Reads the catalog revision of the hosted project (`GET /__part/rev`). The editor server syncs its
 * workspace before answering, so edits another author made reach the preview; the caller reloads
 * the state when the revision differs from the one it holds.
 */
export async function remoteRevision(
  args: { readonly project: string },
  opCtx: IResourceOpContext
): Promise<{ readonly rev?: number }> {
  const url = partApiUrl(`/__part/rev?project=${encodeURIComponent(args.project)}`)
  const res = await opCtx.http.request<{ readonly rev?: number }>(url, { signal: opCtx.signal })
  return res.data
}

/**
 * Agent calls after cursor `args.after` (`GET /__part/agent/activity`); the hosted editor server
 * reads them from the catalog feed.
 */
export async function agentActivity(
  args: { readonly project: string; readonly after: number },
  opCtx: IResourceOpContext
): Promise<{ readonly cursor?: number; readonly items?: readonly unknown[] }> {
  const url = partApiUrl(
    `/__part/agent/activity?project=${encodeURIComponent(args.project)}&after=${args.after}`
  )
  const res = await opCtx.http.request<{
    readonly cursor?: number
    readonly items?: readonly unknown[]
  }>(url, {
    signal: opCtx.signal
  })
  return res.data
}

/**
 * Latest revisions of the hosted project with their author kind, newest first (`GET
 * /__part/changes`); the editor server reads them from the catalog.
 */
export async function listChanges(
  args: { readonly project: string },
  opCtx: IResourceOpContext
): Promise<{ readonly items?: readonly unknown[] }> {
  const url = partApiUrl(`/__part/changes?project=${encodeURIComponent(args.project)}`)
  const res = await opCtx.http.request<{ readonly items?: readonly unknown[] }>(url, {
    signal: opCtx.signal
  })
  return res.data
}

/**
 * Takes back revision `args.rev` (`POST /__part/changes/undo`): the catalog commits a revision
 * giving back what it changed. A refusal (a later revision touched the same files, or no write
 * permission) comes back as `ok: false` with its reason.
 */
export async function undoChange(args: {
  readonly project: string
  readonly rev: number
}): Promise<{ readonly ok: boolean; readonly error?: string }> {
  const res = await fetch(
    partApiUrl(`/__part/changes/undo?project=${encodeURIComponent(args.project)}`),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rev: args.rev })
    }
  )
  if (res.ok) return { ok: true }
  /** Refusal body, when the server sent one. */
  const body = (await res.json().catch(() => ({}))) as { readonly error?: unknown }
  return { ok: false, error: refusalText(body.error, res.status) }
}

/**
 * Tells the agent the page and selected addresses the person views (`POST /__part/agent/viewing`):
 * kept by the local dev server or, for a hosted project, by the catalog. `ok` is false when the
 * server did not keep it, so the caller sends it again.
 */
export async function reportViewing(args: {
  readonly project: string
  readonly pageId: string
  readonly selected: readonly string[]
}): Promise<{ readonly ok: boolean }> {
  const res = await fetch(
    partApiUrl(`/__part/agent/viewing?project=${encodeURIComponent(args.project)}`),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: args.pageId, selected: args.selected })
    }
  )
  return { ok: res.ok }
}

/**
 * Points the agent at `args.address` (`POST /__part/agent/focus`), or clears the focus when the
 * address is empty: kept by the local dev server or, for a hosted project, by the catalog. A
 * refusal comes back as `ok: false` with its reason.
 */
export async function pointAgent(args: {
  readonly project: string
  readonly address: string
}): Promise<{ readonly ok: boolean; readonly error?: string }> {
  const res = await fetch(
    partApiUrl(`/__part/agent/focus?project=${encodeURIComponent(args.project)}`),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(
        args.address ? { address: args.address, addresses: [args.address] } : { clear: true }
      )
    }
  )
  if (res.ok) return { ok: true }
  /** Refusal body, when the server sent one. */
  const body = (await res.json().catch(() => ({}))) as { readonly error?: unknown }
  return { ok: false, error: refusalText(body.error, res.status) }
}

/** Reason of a refused request: the error message the server sent, else the HTTP status. */
function refusalText(error: unknown, status: number): string {
  if (typeof error === 'string') return error
  if (
    error !== null &&
    typeof error === 'object' &&
    typeof (error as { message?: unknown }).message === 'string'
  )
    return (error as { message: string }).message
  return `HTTP ${status}`
}

/** True while a page write of `args.project` is scheduled or in flight (no request is sent). */
export async function isWriting(args: { readonly project: string }): Promise<boolean> {
  return writerPool.writing(args.project)
}

/**
 * Persists a page draft through per-project debounced single-flight `DraftWriter` (`POST
 * /__part/page/:id`).
 */
export function writePage(args: {
  readonly project: string
  readonly page: IPage
  readonly immediate?: boolean
}): Promise<IWritePageResult> {
  return writerPool.write(args.project, args.page, args.immediate === true)
}

/** Persists a store config rewrite or creates a new store file (`POST /__part/store/:id`). */
export async function writeStore(
  args: {
    readonly project: string
    readonly id: string
    readonly config: unknown
    readonly create?: boolean
  },
  opCtx: IResourceOpContext
): Promise<{ readonly ok: boolean; readonly error?: string }> {
  const url = partApiUrl(
    `/__part/store/${encodeURIComponent(args.id)}?project=${encodeURIComponent(args.project)}`
  )
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ config: args.config, create: args.create === true }),
    signal: opCtx.signal
  })
  return (await res.json()) as { readonly ok: boolean; readonly error?: string }
}

/** Fetches selected node metadata and generated React TSX snippet (`GET /__part/node-code`). */
export async function getNodeCode(
  args: { readonly project: string; readonly pageId: string; readonly nodeId: string },
  opCtx: IResourceOpContext
): Promise<{ readonly metadata?: unknown; readonly code: string }> {
  const url = partApiUrl(
    `/__part/node-code?project=${encodeURIComponent(args.project)}&page=${encodeURIComponent(args.pageId)}&node=${encodeURIComponent(args.nodeId)}`
  )
  const res = await opCtx.http.request<{ readonly metadata?: unknown; readonly code: string }>(
    url,
    {
      signal: opCtx.signal
    }
  )
  return res.data
}

/** One unit's source for the inline behaviour editor (`GET /__part/unit-source`). */
export type IUnitSourceResult = {
  readonly ok: boolean
  readonly path?: string
  readonly source?: string
  readonly types?: string
  readonly sourceUrl?: string
  readonly code?: string
  readonly error?: string
}

/** Reads one unit's path, source, context type and source link (`GET /__part/unit-source`). */
export async function getUnitSource(
  args: { readonly project: string; readonly kind: string; readonly id: string },
  opCtx: IResourceOpContext
): Promise<IUnitSourceResult> {
  const url = partApiUrl(
    `/__part/unit-source?project=${encodeURIComponent(args.project)}&kind=${encodeURIComponent(args.kind)}&id=${encodeURIComponent(args.id)}`
  )
  try {
    const res = await fetch(url, { signal: opCtx.signal })
    return (await res.json()) as IUnitSourceResult
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Resolves a `vscode://file...` URL for a unit file and opens it (`GET /__part/open`). */
export async function openSource(
  args: { readonly project: string; readonly relPath: string },
  opCtx: IResourceOpContext
): Promise<{ readonly url?: string }> {
  const url = partApiUrl(
    `/__part/open?project=${encodeURIComponent(args.project)}&file=${encodeURIComponent(args.relPath)}`
  )
  const res = await opCtx.http.request<{ readonly url?: string }>(url, { signal: opCtx.signal })
  if (res.data.url && typeof window !== 'undefined') window.open(res.data.url)
  return res.data
}

/** Per-project FIFO queue serializing `POST /__part/edit` calls so rapid blurs never race. */
class EditCommandQueue {
  /** Tail promise per project id. */
  readonly #chains = new Map<string, Promise<void>>()

  /** Runs `task` after all prior edit commands for `projectId` finish. */
  enqueue<T>(projectId: string, task: () => Promise<T>): Promise<T> {
    const prev = this.#chains.get(projectId) ?? Promise.resolve()
    const next = prev.then(task, task)
    this.#chains.set(
      projectId,
      next.then(
        () => undefined,
        () => undefined
      )
    )
    return next
  }
}

/** Shared per-project serializer for `/__part/edit` calls. */
const editCommandQueue = new EditCommandQueue()

/** Result returned by `POST /__part/edit`. */
export type IEditCommandHttpResult = {
  readonly ok: boolean
  /** Host error code of a refused edit (`PARSE_FAILED`, `EDIT_INVALID_COMMAND`, ...). */
  readonly code?: string
  readonly error?: string
  readonly affectedIds?: readonly string[]
  readonly status?: number
  readonly messageKey?: string
  readonly messageUnitId?: string
  readonly previousValues?: Readonly<Record<string, string | null>>
  readonly previousTarget?: { readonly exists: boolean; readonly value?: unknown }
  /** Node a generator created (`generate-form` names its form node). */
  readonly id?: string
  /** Model fields `generate-form` left out because their type has no single control. */
  readonly skipped?: readonly string[]
}

/** Executes one HTTP request to `POST /__part/edit`. */
async function postEditCommandRequest(
  args: {
    readonly project: string
    readonly command: string
    readonly payload: Readonly<Record<string, unknown>>
  },
  opCtx: IResourceOpContext
): Promise<IEditCommandHttpResult> {
  const url = partApiUrl(`/__part/edit?project=${encodeURIComponent(args.project)}`)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ command: args.command, payload: args.payload, project: args.project }),
      signal: opCtx.signal
    })
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as {
        readonly code?: string
        readonly error?: string
      }
      return {
        ok: false,
        status: res.status,
        ...(body.code === undefined ? {} : { code: body.code }),
        error: body.error ?? `HTTP ${res.status}`
      }
    }
    return (await res.json()) as IEditCommandHttpResult
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Dispatches a serialized shared edit command (`POST /__part/edit`) for node or catalog mutations. */
export function runEditCommand(
  args: {
    readonly project: string
    readonly command: string
    readonly payload: Readonly<Record<string, unknown>>
  },
  opCtx: IResourceOpContext
): Promise<IEditCommandHttpResult> {
  return editCommandQueue.enqueue(args.project, () => postEditCommandRequest(args, opCtx))
}

/** Lists all local presets (`GET /__part/presets`) with their specs and rendered files. */
export async function listPresets(
  _args: unknown,
  opCtx: IResourceOpContext
): Promise<{
  readonly presets: readonly {
    readonly id: string
    readonly name: string
    readonly version?: string
    readonly description?: string
    readonly spec: IPresetSpec
    readonly files: readonly IPresetRenderedFile[]
  }[]
}> {
  const res = await fetch(partApiUrl('/__part/presets'), { signal: opCtx.signal })
  if (!res.ok) return { presets: [] }
  return (await res.json()) as {
    readonly presets: readonly {
      readonly id: string
      readonly name: string
      readonly version?: string
      readonly description?: string
      readonly spec: IPresetSpec
      readonly files: readonly IPresetRenderedFile[]
    }[]
  }
}

/** Fetches one preset spec and its rendered preview files (`GET /__part/presets/:id`). */
export async function getPreset(
  args: { readonly id: string },
  opCtx: IResourceOpContext
): Promise<{
  readonly ok: boolean
  readonly spec?: IPresetSpec
  readonly files?: readonly IPresetRenderedFile[]
}> {
  const res = await fetch(partApiUrl(`/__part/presets/${encodeURIComponent(args.id)}`), {
    signal: opCtx.signal
  })
  if (!res.ok) return { ok: false }
  const data = (await res.json()) as {
    readonly spec?: IPresetSpec
    readonly files?: readonly IPresetRenderedFile[]
  }
  return { ok: true, spec: data.spec, files: data.files }
}

/**
 * Saves a preset spec (`POST /__part/presets/:id`) or requests a live preview (`POST
 * /__part/presets/preview`).
 */
export async function savePreset(
  args: { readonly id: string; readonly spec: IPresetSpec; readonly previewOnly?: boolean },
  opCtx: IResourceOpContext
): Promise<{
  readonly ok: boolean
  readonly spec?: IPresetSpec
  readonly files?: readonly IPresetRenderedFile[]
  readonly error?: string
}> {
  const url = partApiUrl(
    args.previewOnly ? '/__part/presets/preview' : `/__part/presets/${encodeURIComponent(args.id)}`
  )
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spec: args.spec, previewOnly: args.previewOnly === true }),
      signal: opCtx.signal
    })
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
    return (await res.json()) as {
      readonly ok: boolean
      readonly spec?: IPresetSpec
      readonly files?: readonly IPresetRenderedFile[]
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Creates a new metadata page (`POST /__part/page`). */
export async function createPage(
  args: {
    readonly project: string
    readonly id: string
    readonly route?: string
    readonly title?: string
  },
  opCtx: IResourceOpContext
): Promise<{ readonly ok: boolean; readonly id?: string; readonly error?: string }> {
  const url = partApiUrl(`/__part/page?project=${encodeURIComponent(args.project)}`)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: args.id, route: args.route, title: args.title }),
      signal: opCtx.signal
    })
    const data = (await res.json().catch(() => ({}))) as {
      readonly ok?: boolean
      readonly id?: string
      readonly error?: string
    }
    return res.ok
      ? { ok: true, id: data.id ?? args.id }
      : { ok: false, error: data.error ?? `HTTP ${res.status}` }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Deletes a metadata page (`DELETE /__part/page/:id`). */
export async function deletePage(
  args: { readonly project: string; readonly id: string },
  opCtx: IResourceOpContext
): Promise<{ readonly ok: boolean; readonly id?: string; readonly error?: string }> {
  const url = partApiUrl(
    `/__part/page/${encodeURIComponent(args.id)}?project=${encodeURIComponent(args.project)}`
  )
  try {
    const res = await fetch(url, { method: 'DELETE', signal: opCtx.signal })
    const data = (await res.json().catch(() => ({}))) as {
      readonly ok?: boolean
      readonly id?: string
      readonly error?: string
    }
    return res.ok
      ? { ok: true, id: data.id ?? args.id }
      : { ok: false, error: data.error ?? `HTTP ${res.status}` }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Creates any `defineXXX` metadata unit file (`POST /__part/unit`). */
export async function createUnit(
  args: {
    readonly project: string
    readonly kind: string
    readonly id: string
    readonly source?: string
    /** Plain config written as the unit literal when no source is given. */
    readonly config?: Readonly<Record<string, unknown>>
  },
  opCtx: IResourceOpContext
): Promise<{ readonly ok: boolean; readonly path?: string; readonly error?: string }> {
  const url = partApiUrl(`/__part/unit?project=${encodeURIComponent(args.project)}`)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: args.kind,
        id: args.id,
        ...(args.source ? { source: args.source } : {}),
        ...(args.config ? { config: args.config } : {})
      }),
      signal: opCtx.signal
    })
    const data = (await res.json().catch(() => ({}))) as {
      readonly ok?: boolean
      readonly path?: string
      readonly error?: string
    }
    return res.ok
      ? { ok: true, path: data.path }
      : { ok: false, error: data.error ?? `HTTP ${res.status}` }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export default defineResource({
  operations: {
    listProjects: 'listProjects',
    getState: 'getState',
    remoteRevision: 'remoteRevision',
    isWriting: 'isWriting',
    adoptedRevision: 'adoptedRevision',
    adoptRevision: 'adoptRevision',
    agentActivity: 'agentActivity',
    pointAgent: 'pointAgent',
    reportViewing: 'reportViewing',
    listChanges: 'listChanges',
    undoChange: 'undoChange',
    writePage: 'writePage',
    writeStore: 'writeStore',
    getNodeCode: 'getNodeCode',
    openSource: 'openSource',
    getUnitSource: 'getUnitSource',
    runEditCommand: 'runEditCommand',
    listPresets: 'listPresets',
    getPreset: 'getPreset',
    savePreset: 'savePreset',
    createPage: 'createPage',
    deletePage: 'deletePage',
    createUnit: 'createUnit'
  },
  io: {
    listProjects: { input: 'studio-void', output: 'studio-project' },
    getState: { input: 'studio-project', output: 'studio-result' },
    remoteRevision: { input: 'studio-project', output: 'studio-result' },
    isWriting: { input: 'studio-project', output: 'studio-result' },
    adoptedRevision: { input: 'studio-project', output: 'studio-result' },
    adoptRevision: { input: 'studio-project', output: 'studio-void' },
    agentActivity: { input: 'studio-project', output: 'studio-result' },
    pointAgent: { input: 'studio-action', output: 'studio-result' },
    reportViewing: { input: 'studio-project', output: 'studio-result' },
    listChanges: { input: 'studio-project', output: 'studio-result' },
    undoChange: { input: 'studio-project', output: 'studio-result' },
    writePage: { input: 'studio-project', output: 'studio-result' },
    writeStore: { input: 'studio-action', output: 'studio-result' },
    getNodeCode: { input: 'studio-project', output: 'studio-result' },
    openSource: { input: 'studio-project', output: 'studio-result' },
    getUnitSource: { input: 'studio-action', output: 'studio-result' },
    runEditCommand: { input: 'studio-action', output: 'studio-result' },
    listPresets: { input: 'studio-void', output: 'studio-result' },
    getPreset: { input: 'studio-action', output: 'studio-result' },
    savePreset: { input: 'studio-action', output: 'studio-result' },
    createPage: { input: 'studio-action', output: 'studio-result' },
    deletePage: { input: 'studio-action', output: 'studio-result' },
    createUnit: { input: 'studio-action', output: 'studio-result' }
  }
})
