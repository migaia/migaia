/**
 * Acceptance tests for project source tree storage: monotonic revision increments on multi-file
 * pushes, member and project-scoped token access isolation, and push audit recording.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { codeOf, Org } from './org.ts'

/** Minimal tree entry returned by `GET /tree`. */
type IListedTreeFile = {
  readonly path: string
  readonly hash: string
  readonly size: number
}

/** Minimal audit entry returned by `audit.list`. */
type IListedAuditEntry = {
  readonly command?: string
  readonly action: string
  readonly outcome: string
  readonly principal: string
  readonly targets: readonly { readonly module?: string }[]
}

/** Open fixtures closed after each test. */
const openFixtures: Org[] = []

afterEach(async () => {
  for (const org of openFixtures.splice(0)) await org.close()
})

/** Opens an isolated tenant fixture and registers it for teardown. */
async function openOrg(): Promise<Org> {
  /** Fresh catalog fixture with `shop`/`ops` workspaces and project `site`. */
  const org = await Org.open()
  openFixtures.push(org)
  return org
}

/** Issues a personal access token with optional project narrowing scope. */
async function issueScopedPat(
  org: Org,
  session: string,
  options: {
    readonly label: string
    readonly access: 'read' | 'write'
    readonly scope?: { readonly workspace: string; readonly project?: string }
  }
): Promise<string> {
  /** Token creation response. */
  const answer = await org.h.call(
    'auth.createPersonalToken',
    {
      label: options.label,
      access: options.access,
      expiresInDays: 1,
      ...(options.scope === undefined ? {} : { scope: options.scope })
    },
    { session, tenant: org.tenant }
  )
  expect(answer.status).toBe(200)
  return answer.body.output.token as string
}

/** Collects sorted paths from a tree listing without nesting callbacks inside tests. */
function sortedPathsOf(files: readonly IListedTreeFile[]): string[] {
  /** Collected file paths. */
  const paths: string[] = []
  for (const file of files) paths.push(file.path)
  return paths.sort()
}

/** Finds a tree file entry by exact path. */
function findTreeFile(
  files: readonly IListedTreeFile[],
  path: string
): IListedTreeFile | undefined {
  for (const file of files) if (file.path === path) return file
  return undefined
}

/** Filters audit items to `tree.push` entries. */
function filterTreePushAudits(items: readonly IListedAuditEntry[]): IListedAuditEntry[] {
  /** Matching audit entries. */
  const out: IListedAuditEntry[] = []
  for (const item of items) if (item.command === 'tree.push') out.push(item)
  return out
}

/** Extracts `module` target names from an audit record. */
function moduleTargetsOf(entry: IListedAuditEntry | undefined): (string | undefined)[] {
  /** Collected target strings. */
  const out: (string | undefined)[] = []
  for (const target of entry?.targets ?? []) out.push(target.module)
  return out
}

describe('project source tree storage, scoped read isolation, and push auditing', () => {
  it('increments revision on a 3-file push, enforces member and project-scoped token visibility, and audits pushes', async () => {
    /** Tenant fixture with two projects (`site` and `other`). */
    const org = await openOrg()
    await org.project('other')
    /** Authorized member holding read access only on `shop/site`. */
    const authorizedMember = await org.member('reader@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Tenant member without any grant on `shop/site`. */
    const unauthorizedMember = await org.member('nogrant@x.io', [
      { scope: { workspace: 'shop', project: 'other' }, access: 'read' }
    ])
    /** External user in another tenant. */
    const outsider = await org.h.signup('outsider@x.io', 'Outsider')
    /** Personal access token narrowed strictly to `shop/site`. */
    const siteOnlyToken = await issueScopedPat(org, org.owner.session, {
      label: 'site-only-read',
      access: 'read',
      scope: { workspace: 'shop', project: 'site' }
    })

    /** Base HTTP path for `shop/site` and `shop/other`. */
    const siteBase = `/t/${org.tenant}/w/shop/p/site`
    const otherBase = `/t/${org.tenant}/w/shop/p/other`

    // Seed `shop/other` so project-scoped token isolation proves real concealment.
    const otherPush = await org.h.request(
      'PUT',
      `${otherBase}/tree`,
      {
        base: 0,
        changes: [{ path: 'part.project.json', content: '{"org":"x","project":"other"}' }]
      },
      { session: org.owner.session }
    )
    expect(otherPush.status).toBe(200)

    /** Push 3 source/metadata files into `shop/site` and verify rev advances 0 -> 1. */
    const pushRes = await org.h.request(
      'PUT',
      `${siteBase}/tree`,
      {
        base: 0,
        changes: [
          { path: 'part.project.json', content: '{"org":"acme","project":"site"}' },
          {
            path: 'pages/home.json',
            content: '{"id":"home","route":"/","root":{"id":"r","part":"layout:shell"}}'
          },
          { path: 'stores/ui.ts', content: 'export const initial = { activeTab: "orders" }\n' }
        ]
      },
      { session: org.owner.session }
    )
    expect(pushRes.status).toBe(200)
    expect(pushRes.body.rev).toBe(1)
    expect(pushRes.body.changed).toEqual(['part.project.json', 'pages/home.json', 'stores/ui.ts'])

    // Authorized member can read both the tree listing and every blob.
    const memberRead = await org.h.request('GET', `${siteBase}/tree`, undefined, {
      session: authorizedMember.session
    })
    expect(memberRead.status).toBe(200)
    expect(memberRead.body.rev).toBe(1)
    /** Listed file entries in `shop/site`. */
    const files = memberRead.body.files as readonly IListedTreeFile[]
    expect(sortedPathsOf(files)).toEqual(['pages/home.json', 'part.project.json', 'stores/ui.ts'])
    /** Blob entry for `stores/ui.ts`. */
    const uiEntry = findTreeFile(files, 'stores/ui.ts')
    expect(uiEntry).toBeDefined()
    const blobRes = await org.h.request(
      'GET',
      `${siteBase}/tree/blobs/${encodeURIComponent(uiEntry?.hash ?? '')}`,
      undefined,
      { session: authorizedMember.session }
    )
    expect(blobRes.status).toBe(200)
    expect(blobRes.text).toBe('export const initial = { activeTab: "orders" }\n')

    // Unauthorized tenant member and external outsider cannot see `shop/site`.
    const deniedMember = await org.h.request('GET', `${siteBase}/tree`, undefined, {
      session: unauthorizedMember.session
    })
    expect(deniedMember.status).toBe(404)
    expect(codeOf(deniedMember)).toBe(PartCatalogErrorCode.scopeNotFound)

    const deniedOutsider = await org.h.request('GET', `${siteBase}/tree`, undefined, {
      session: outsider.session
    })
    expect(deniedOutsider.status).toBe(404)
    expect(codeOf(deniedOutsider)).toBe(PartCatalogErrorCode.scopeNotFound)

    // Project-scoped token reads `shop/site` and cannot read `shop/other`.
    const tokenSiteRead = await org.h.request('GET', `${siteBase}/tree`, undefined, {
      bearer: siteOnlyToken,
      origin: null
    })
    expect(tokenSiteRead.status).toBe(200)
    expect(tokenSiteRead.body.rev).toBe(1)

    const tokenOtherRead = await org.h.request('GET', `${otherBase}/tree`, undefined, {
      bearer: siteOnlyToken,
      origin: null
    })
    expect(tokenOtherRead.status).toBe(404)
    expect(codeOf(tokenOtherRead)).toBe(PartCatalogErrorCode.scopeNotFound)

    // Push must be recorded in the project audit trail without leaking source text.
    const auditPage = await org.read('audit.list', { project: 'site' })
    /** Audit entries recorded for `tree.push`. */
    const pushAudits = filterTreePushAudits(auditPage.items as readonly IListedAuditEntry[])
    expect(pushAudits).toHaveLength(1)
    expect(pushAudits[0]?.action).toBe('upload')
    expect(pushAudits[0]?.outcome).toBe('ok')
    expect(pushAudits[0]?.principal).toBe(org.owner.id)
    expect(moduleTargetsOf(pushAudits[0])).toEqual([
      'part.project.json',
      'pages/home.json',
      'stores/ui.ts'
    ])
    expect(JSON.stringify(pushAudits[0])).not.toContain('activeTab')
  })
})
