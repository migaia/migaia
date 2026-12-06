/** Grant-based workspace and project listing helpers split from `identity/permissions.ts`. */
import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import { holderOf, insideTokenScope, tokenScopeOf } from './permissions-helpers.ts'
import type { IProjectFact, IProjectFacts, IResolvedPrincipal } from './types.ts'

/** Lists the project facts a caller holds explicit project grants on inside one workspace. */
export async function listGrantedProjectFacts(
  tx: ICatalogKv,
  facts: IProjectFacts,
  principal: IResolvedPrincipal,
  tenant: string,
  workspace: string
): Promise<IProjectFact[]> {
  /** Holder. */
  const holder = holderOf(principal)
  /** Prefix of project grants in the workspace. */
  const prefix = `${StoreKey.tenant.grantPrefix(tenant, holder.kind, holder.id)}p/${encodeURIComponent(workspace)}/`
  /** Facts. */
  const out: IProjectFact[] = []
  for (const entry of await tx.scan(prefix)) {
    /** Fact of the granted project. */
    const fact = await facts.get(
      tx,
      tenant,
      workspace,
      decodeURIComponent(entry.key.slice(prefix.length))
    )
    if (fact !== undefined) out.push(fact)
  }
  return out
}

/** Workspaces the caller holds any workspace or project grant in. Linear in its grants. */
export async function listGrantedWorkspaces(
  tx: ICatalogKv,
  principal: IResolvedPrincipal,
  tenant: string
): Promise<Set<string>> {
  /** Holder. */
  const holder = holderOf(principal)
  /** Grant prefix. */
  const prefix = StoreKey.tenant.grantPrefix(tenant, holder.kind, holder.id)
  /** Granted workspace ids. */
  const granted = new Set<string>()
  for (const entry of await tx.scan(prefix))
    granted.add(decodeURIComponent(entry.key.slice(prefix.length).split('/')[1] as string))
  return granted
}

/**
 * Paginated visible projects for callers holding only project grants in `workspace`. Scans project
 * grant keys in canonical store order with `limit + 1` lookahead.
 */
export async function paginateGrantedProjects<TCan extends { readonly delete: boolean }>(
  tx: ICatalogKv,
  facts: IProjectFacts,
  principal: IResolvedPrincipal,
  tenant: string,
  workspace: string,
  options: { readonly deleted: boolean; readonly cursor?: string; readonly limit: number },
  computeCan: (fact: IProjectFact) => Promise<TCan>
): Promise<{
  readonly items: readonly { readonly fact: IProjectFact; readonly can: TCan }[]
  readonly cursor?: string
}> {
  /** Holder. */
  const holder = holderOf(principal)
  /** Prefix of project grants in the workspace. */
  const prefix = `${StoreKey.tenant.grantPrefix(tenant, holder.kind, holder.id)}p/${encodeURIComponent(workspace)}/`
  /** Token scope for narrowing returned projects. */
  const tokenScope = tokenScopeOf(principal)
  /** Matched rows collected up to `limit + 1` to detect whether another page follows. */
  const matched: { readonly fact: IProjectFact; readonly can: TCan }[] = []
  /** Exclusive cursor key advancing across grant batches. */
  let after = options.cursor === undefined ? undefined : prefix + encodeURIComponent(options.cursor)
  while (matched.length <= options.limit) {
    /** Batch of grant keys starting after `after`. */
    const batch = await tx.scan(prefix, {
      ...(after === undefined ? {} : { after }),
      limit: options.limit + 1
    })
    if (batch.length === 0) break
    for (const entry of batch) {
      after = entry.key
      /** Decoded project id from the grant key. */
      const project = decodeURIComponent(entry.key.slice(prefix.length))
      if (!insideTokenScope(tokenScope, workspace, project)) continue
      /** Fact of the granted project. */
      const fact = await facts.get(tx, tenant, workspace, project)
      if (fact === undefined || (fact.state === 'deleted') !== options.deleted) continue
      /** Flags on the project. */
      const can = await computeCan(fact)
      if (fact.state === 'deleted' && !can.delete) continue
      matched.push({ fact, can })
      if (matched.length > options.limit) break
    }
    if (batch.length < options.limit + 1) break
  }
  /** True when another visible project follows this page. */
  const hasMore = matched.length > options.limit
  /** Items belonging to this page. */
  const items = hasMore ? matched.slice(0, options.limit) : matched
  /** Last project id on this page, emitted as cursor only when more items follow. */
  const next = hasMore ? items.at(-1)?.fact.id : undefined
  return next === undefined ? { items } : { items, cursor: next }
}
