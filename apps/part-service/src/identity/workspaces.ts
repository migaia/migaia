import { CatalogFailure, Code } from '../failure.ts'
import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import type { IDeletedWorkspaceRecord, IWorkspaceRecord } from './types.ts'

/**
 * Refuses a write into a workspace that is gone. Permission is checked before a write waits its
 * turn, so a delete may finish in between; every writer that creates keys of a workspace calls this
 * once its turn came, with the view it writes through.
 */
export async function requireWorkspace(
  kv: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<void> {
  if ((await kv.json(StoreKey.tenant.workspace(tenant, workspace))) === undefined)
    throw new CatalogFailure(Code.scopeNotFound)
}

/** Rule severity values stored on a workspace; `default` is stored as "no key". */
export type IRuleSeverityValue = 'error' | 'warning' | 'off' | 'default'

/**
 * Workspace records `t/<T>/ws/<W>`: identity stores them; catalog-org reads the rule severity
 * setting and writes it through `setRuleSeverity` inside its own transaction.
 */
export class WorkspaceRecords {
  /** One workspace record. */
  get(tx: ICatalogKv, tenant: string, workspace: string): Promise<IWorkspaceRecord | undefined> {
    return tx.json<IWorkspaceRecord>(StoreKey.tenant.workspace(tenant, workspace))
  }

  /** Record of a deleted workspace that can still be restored. */
  deleted(
    tx: ICatalogKv,
    tenant: string,
    workspace: string
  ): Promise<IDeletedWorkspaceRecord | undefined> {
    return tx.json<IDeletedWorkspaceRecord>(StoreKey.tenant.deletedWorkspace(tenant, workspace))
  }

  /** Writes a workspace record. */
  put(tx: ICatalogKv, tenant: string, record: IWorkspaceRecord): Promise<void> {
    return tx.put(StoreKey.tenant.workspace(tenant, record.id), record)
  }

  /** One key-ordered page of a tenant's workspaces. */
  async page(
    tx: ICatalogKv,
    tenant: string,
    page: { readonly cursor?: string; readonly limit: number }
  ): Promise<{ readonly items: IWorkspaceRecord[]; readonly next?: string }> {
    /** Prefix. */
    const prefix = StoreKey.tenant.workspacePrefix(tenant)
    /** One extra entry tells whether a next page exists. */
    const entries = await tx.scan<IWorkspaceRecord>(prefix, {
      ...(page.cursor === undefined ? {} : { after: prefix + encodeURIComponent(page.cursor) }),
      limit: page.limit + 1
    })
    /** Page items. */
    const items = entries.slice(0, page.limit).map((entry) => entry.value)
    return entries.length > page.limit
      ? { items, next: (items[items.length - 1] as IWorkspaceRecord).id }
      : { items }
  }

  /**
   * Sets one rule's severity on the workspace record; `default` deletes the rule's key so the
   * built-in default applies again. No separate settings key exists.
   */
  async setRuleSeverity(
    tx: ICatalogKv,
    tenant: string,
    workspace: string,
    rule: string,
    value: IRuleSeverityValue
  ): Promise<IWorkspaceRecord | undefined> {
    /** Record. */
    const record = await this.get(tx, tenant, workspace)
    if (record === undefined) return undefined
    /** New severity table. */
    const severity: Record<string, 'error' | 'warning' | 'off'> = { ...record.ruleSeverity }
    if (value === 'default') delete severity[rule]
    else severity[rule] = value
    /** Updated record. */
    const next: IWorkspaceRecord = {
      ...record,
      ruleSeverity: severity,
      version: record.version + 1
    }
    await this.put(tx, tenant, next)
    return next
  }
}
