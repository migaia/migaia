import type { IAuditRecord } from '@migaia/part-contract'
import type { IAuditScope } from './failure.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

/** Audit record fields the writer fills from the scope. */
export type IAuditEntry = Omit<IAuditRecord, 'tenant' | 'workspace' | 'project'>

/** Key prefix, scope segment and counter key of one tenant audit scope. */
function tenantScopeParts(scope: {
  readonly tenant: string
  readonly workspace?: string
  readonly project?: string
}): { readonly prefix: string; readonly segment: string } {
  if (scope.workspace !== undefined && scope.project !== undefined)
    return {
      prefix: StoreKey.projectScope(scope.tenant, scope.workspace, scope.project),
      segment: `p~${encodeURIComponent(scope.workspace)}~${encodeURIComponent(scope.project)}`
    }
  if (scope.workspace !== undefined)
    return {
      prefix: StoreKey.workspaceScope(scope.tenant, scope.workspace),
      segment: `w~${encodeURIComponent(scope.workspace)}`
    }
  return { prefix: StoreKey.tenant.scope(scope.tenant), segment: 't' }
}

/** Reads, increments and stores one audit sequence counter; returns the new value. */
async function nextSeq(tx: ICatalogKv, key: string): Promise<number> {
  /** Next sequence number. */
  const seq = ((await tx.json<number>(key)) ?? 0) + 1
  await tx.put(key, seq)
  return seq
}

/** Filter of `audit.list`; times are RFC 3339 strings compared as text. */
export type IAuditFilter = {
  readonly project?: string
  readonly workspace?: string
  readonly principal?: string
  /** Optional allowlist of principal IDs enforced inside the query before LIMIT/cursor paging. */
  readonly allowedPrincipals?: ReadonlySet<string>
  readonly source?: string
  readonly credential?: string
  readonly command?: string
  readonly from?: string
  readonly to?: string
}

/** Scan budget per page: at most this many index keys per returned slot. */
const SCAN_FACTOR = 4

/** True when a record passes the per-entry conditions of a filter. */
function auditMatches(record: IAuditRecord, filter: IAuditFilter): boolean {
  return (
    (filter.project === undefined || record.project === filter.project) &&
    (filter.workspace === undefined || record.workspace === filter.workspace) &&
    (filter.principal === undefined || record.principal === filter.principal) &&
    (filter.allowedPrincipals === undefined || filter.allowedPrincipals.has(record.principal)) &&
    (filter.source === undefined || record.authorKind === filter.source) &&
    (filter.credential === undefined || record.credential === filter.credential) &&
    (filter.command === undefined || record.command === filter.command) &&
    (filter.from === undefined || record.at >= filter.from) &&
    (filter.to === undefined || record.at <= filter.to)
  )
}

/**
 * Audit trail: one key per record written inside the command's own transaction, plus principal,
 * author-kind and project indexes. Records never carry tokens, config values or source text
 * (callers build them from targets only). The service log is separate.
 */
export class AuditTrail {
  /**
   * Writes one audit record inside the caller's transaction: one key per record, the per-scope
   * sequence counter read and written in the same transaction (so two scopes writing in the same
   * millisecond never collide), and the principal, author-kind and project indexes. Account records
   * go under the user's `id/account-audit/` prefix without a `tenant` field. O(1) writes.
   */
  async append(tx: ICatalogKv, scope: IAuditScope, entry: IAuditEntry): Promise<string> {
    if ('account' in scope) {
      /** Account sequence number. */
      const seq = await nextSeq(tx, StoreKey.identity.accountAuditSeq(scope.account))
      /** Account audit key. */
      const key = StoreKey.identity.accountAudit(scope.account, entry.at, seq)
      await tx.put(key, entry)
      return key
    }
    /** Scope prefix and segment. */
    const parts = tenantScopeParts(scope)
    /** Scope sequence number. */
    const seq = await nextSeq(tx, StoreKey.tenant.auditSeq(parts.prefix))
    /** Stored record. */
    const record: IAuditRecord = { ...entry, ...scope }
    /** Main key. */
    const key = StoreKey.tenant.audit(scope.tenant, entry.at, parts.segment, seq)
    await tx.put(key, record)
    await tx.put(
      StoreKey.tenant.auditBy(scope.tenant, entry.principal, entry.at, parts.segment, seq),
      key
    )
    await tx.put(
      StoreKey.tenant.auditKind(scope.tenant, entry.authorKind, entry.at, parts.segment, seq),
      key
    )
    if (scope.workspace !== undefined && scope.project !== undefined)
      await tx.put(
        StoreKey.tenant.auditProject(
          scope.tenant,
          scope.workspace,
          scope.project,
          entry.at,
          parts.segment,
          seq
        ),
        key
      )
    return key
  }

  /**
   * Queries audit records directly from per-principal indexes (`audit-by/<principal>/`) for a
   * bounded set of allowed principals (e.g. Demo owner + calling user) without scanning or
   * filtering any other user's audit entries in memory.
   */
  async #listByAllowedPrincipals(
    kv: ICatalogKv,
    tenant: string,
    filter: IAuditFilter,
    allowedPrincipals: ReadonlySet<string>,
    page: { readonly limit: number; readonly cursor?: string }
  ): Promise<{ readonly items: readonly IAuditRecord[]; readonly next?: string }> {
    /** Per-principal scan streams keyed by principal ID. */
    const streams: {
      readonly prefix: string
      readonly entries: { readonly suffix: string; readonly mainKey: string }[]
      cursorIdx: number
    }[] = []
    const fetchLimit = page.limit + 1
    for (const principal of allowedPrincipals) {
      const pPrefix = `${StoreKey.tenant.scope(tenant)}/audit-by/${encodeURIComponent(principal)}/`
      const raw = await kv.scan<string>(pPrefix, {
        ...(page.cursor === undefined ? {} : { after: pPrefix + page.cursor }),
        limit: fetchLimit * SCAN_FACTOR
      })
      if (raw.length > 0) {
        streams.push({
          prefix: pPrefix,
          entries: raw.map((e) => ({ suffix: e.key.slice(pPrefix.length), mainKey: e.value })),
          cursorIdx: 0
        })
      }
    }

    const items: IAuditRecord[] = []
    let lastSuffix: string | undefined
    while (items.length < page.limit) {
      let bestStream: (typeof streams)[number] | undefined
      let bestSuffix = ''
      for (const s of streams) {
        const head = s.entries[s.cursorIdx]
        if (head === undefined) continue
        if (bestStream === undefined || head.suffix < bestSuffix) {
          bestStream = s
          bestSuffix = head.suffix
        }
      }
      if (bestStream === undefined) break
      const picked = bestStream.entries[bestStream.cursorIdx]!
      bestStream.cursorIdx += 1
      lastSuffix = picked.suffix
      const record = await kv.json<IAuditRecord>(picked.mainKey)
      if (record !== undefined && auditMatches(record, filter)) {
        items.push(record)
      }
    }

    const hasMore = streams.some((s) => s.cursorIdx < s.entries.length)
    return hasMore && lastSuffix !== undefined ? { items, next: lastSuffix } : { items }
  }

  /**
   * One page of a tenant's audit, oldest first. The scanned index is the project, principal or
   * source index when the filter names one, else the main key list; other conditions are compared
   * per record. When `allowedPrincipals` is given without a more specific index, queries directly
   * from each allowed principal's `audit-by/<principal>/` index.
   */
  async list(
    kv: ICatalogKv,
    tenant: string,
    filter: IAuditFilter,
    page: { readonly limit: number; readonly cursor?: string }
  ): Promise<{ readonly items: readonly IAuditRecord[]; readonly next?: string }> {
    if (
      filter.allowedPrincipals !== undefined &&
      filter.principal === undefined &&
      filter.project === undefined &&
      filter.source === undefined
    ) {
      return this.#listByAllowedPrincipals(kv, tenant, filter, filter.allowedPrincipals, page)
    }
    /** Scanned prefix. */
    const prefix =
      filter.project !== undefined && filter.workspace !== undefined
        ? `${StoreKey.tenant.scope(tenant)}/audit-proj/${encodeURIComponent(filter.workspace)}/${encodeURIComponent(filter.project)}/`
        : filter.principal !== undefined
          ? `${StoreKey.tenant.scope(tenant)}/audit-by/${encodeURIComponent(filter.principal)}/`
          : filter.source !== undefined
            ? `${StoreKey.tenant.scope(tenant)}/audit-kind/${filter.source}/`
            : StoreKey.tenant.auditPrefix(tenant)
    /** Whether index values point at main keys. */
    const indexed = prefix !== StoreKey.tenant.auditPrefix(tenant)
    /** Matching records collected up to `page.limit`. */
    const items: IAuditRecord[] = []
    /** Last key consumed. */
    let last: string | undefined
    /** Cursor for multi-batch scanning when `allowedPrincipals` filters inside the query. */
    let scanAfter: string | undefined = page.cursor === undefined ? undefined : prefix + page.cursor
    /** Maximum batch size per KV scan. */
    const batchSize = page.limit * SCAN_FACTOR
    /** Maximum scan rounds to keep privacy-filtered pages full without returning empty pages. */
    const maxRounds = filter.allowedPrincipals !== undefined ? 16 : 1
    /** Whether more matching or unscanned rows may exist beyond the consumed cursor. */
    let hasMore = false

    for (let round = 0; round < maxRounds; round += 1) {
      const entries = await kv.scan<unknown>(prefix, {
        ...(scanAfter === undefined ? {} : { after: scanAfter }),
        limit: batchSize
      })
      if (entries.length === 0) {
        hasMore = false
        break
      }
      let filled = false
      for (const entry of entries) {
        const record = indexed
          ? await kv.json<IAuditRecord>(entry.value as string)
          : (entry.value as IAuditRecord)
        last = entry.key
        scanAfter = entry.key
        if (record !== undefined && auditMatches(record, filter)) items.push(record)
        if (items.length >= page.limit) {
          filled = true
          break
        }
      }
      if (filled) {
        hasMore = true
        break
      }
      if (entries.length < batchSize) {
        hasMore = false
        break
      }
      hasMore = true
    }
    return hasMore && last !== undefined ? { items, next: last.slice(prefix.length) } : { items }
  }
}
