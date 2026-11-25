import type { IProjectFact, IProjectFacts, ProjectFactState } from './identity/types.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

/** Project index value: what identity needs of a project. */
type IProjectIndexEntry = { readonly createdBy: string; readonly state: ProjectFactState }

/**
 * Catalog-org's implementation of identity's project facts port, over the per-workspace project
 * index `W/projects/<project>` that the project commands write in the same transaction as the
 * project record. `get` is one key read; `list` is one ordered scan, linear in the page.
 */
export class ProjectIndexFacts implements IProjectFacts {
  /** One project's facts. */
  async get(
    tx: ICatalogKv,
    tenant: string,
    workspace: string,
    project: string
  ): Promise<IProjectFact | undefined> {
    /** Index entry. */
    const entry = await tx.json<IProjectIndexEntry>(
      StoreKey.projectIndex(tenant, workspace, project)
    )
    return entry === undefined
      ? undefined
      : { id: project, createdBy: entry.createdBy, state: entry.state }
  }

  /** One key-ordered page; deleted projects only with `deleted: true`. */
  async list(
    tx: ICatalogKv,
    tenant: string,
    workspace: string,
    page: { readonly deleted: boolean; readonly cursor?: string; readonly limit: number }
  ): Promise<{ readonly items: readonly IProjectFact[]; readonly cursor?: string }> {
    /** Prefix. */
    const prefix = StoreKey.projectIndexPrefix(tenant, workspace)
    /** Batch size per KV scan (at least `limit + 1` so lookahead fits in one scan when unfiltered). */
    const batch = Math.max(page.limit + 1, 16)
    /** Filtered facts collected up to `limit + 1` for exact lookahead. */
    const matched: IProjectFact[] = []
    /** Last scanned key cursor for advancing across filtered entries. */
    let after = page.cursor === undefined ? undefined : prefix + encodeURIComponent(page.cursor)
    while (matched.length <= page.limit) {
      /** Raw index entries from the current scan batch. */
      const entries = await tx.scan<IProjectIndexEntry>(prefix, {
        ...(after === undefined ? {} : { after }),
        limit: batch
      })
      if (entries.length === 0) break
      for (const entry of entries) {
        /** Decoded project fact. */
        const fact: IProjectFact = {
          id: decodeURIComponent(entry.key.slice(prefix.length)),
          createdBy: entry.value.createdBy,
          state: entry.value.state
        }
        if ((fact.state === 'deleted') !== page.deleted) continue
        matched.push(fact)
        if (matched.length > page.limit) break
      }
      if (entries.length < batch) break
      after = entries.at(-1)?.key
    }
    /** True when at least one more matching project follows this page. */
    const hasMore = matched.length > page.limit
    /** Items belonging to this page. */
    const items = hasMore ? matched.slice(0, page.limit) : matched
    /** Next cursor from the last matched item, emitted only when more items follow. */
    const next = hasMore ? items.at(-1)?.id : undefined
    return next === undefined ? { items } : { items, cursor: next }
  }
}
