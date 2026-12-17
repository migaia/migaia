/**
 * A workspace can be a monorepo root. Turned on when the workspace is created, it owns the npm
 * scope every project's package name carries, the package manager, the lint, format and type-check
 * tools, the tsconfig path aliases, the package registries and the git settings. Its projects are
 * packages under `packages/<project>`: their `package.json` keeps only package-level fields and the
 * root files are rendered from the workspace. Without it, every project is its own app with its own
 * name and its own toolchain.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { key } from './identity/harness.ts'
import { codeOf, Org } from './org.ts'

/** Open fixtures closed after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Tree listing entry. */
type ITreeEntry = { readonly path: string; readonly hash: string }

/** Monorepo settings of workspace `mono` in the cases. */
const MONOREPO = {
  scope: 'acme',
  packageManager: 'bun',
  lint: true,
  format: true,
  formatter: 'bun',
  typeChecker: 'bun',
  pathAliases: [{ pattern: '@/*', target: './src/*' }],
  registries: [{ scope: '@acme', url: 'https://npm.acme.dev', tokenEnv: 'ACME_NPM_TOKEN' }],
  gitConfig: [{ key: 'core.autocrlf', value: 'false' }],
  repository: 'https://git.acme.dev/acme/mono.git'
} as const

/** Opens a fixture with monorepo workspace `mono`. */
async function monoOrg(): Promise<Org> {
  /** Fixture with workspaces `shop` and `ops`. */
  const org = await Org.open()
  open.push(org)
  await org.h.call(
    'org.createWorkspace',
    { idempotencyKey: key(), id: 'mono', title: 'Mono', monorepo: MONOREPO },
    { session: org.owner.session, tenant: org.tenant }
  )
  return org
}

/** Applies the scaffold to new project `id` of `workspace` with `extra` added to the input. */
async function scaffold(org: Org, workspace: string, id: string, extra: Record<string, unknown>) {
  await org.ok(
    'org.createProject',
    { id, title: id, preset: 'admin' },
    org.owner.session,
    workspace
  )
  return org.h.request(
    'POST',
    `/t/${org.tenant}/w/${workspace}/p/${id}/cmd/project.applyScaffold`,
    { input: { presetId: 'admin', projectKind: 'app', ...extra } },
    { session: org.owner.session }
  )
}

/** Files of project `id` of `workspace`, path to text. */
async function filesOf(org: Org, workspace: string, id: string): Promise<Map<string, string>> {
  /** Project base path. */
  const base = `/t/${org.tenant}/w/${workspace}/p/${id}`
  /** Tree listing. */
  const tree = await org.h.request('GET', `${base}/tree`, undefined, {
    session: org.owner.session
  })
  /** Texts by path. */
  const out = new Map<string, string>()
  for (const entry of tree.body.files as ITreeEntry[]) {
    /** Blob answer. */
    const blob = await org.h.request(
      'GET',
      `${base}/tree/blobs/${encodeURIComponent(entry.hash)}`,
      undefined,
      { session: org.owner.session }
    )
    out.set(entry.path, blob.text)
  }
  return out
}

describe('monorepo workspaces', () => {
  it('report their scope and package manager in the workspace list', async () => {
    /** Fixture. */
    const org = await monoOrg()
    /** Listed workspaces. */
    const listed = await org.h.call(
      'org.listWorkspaces',
      {},
      { session: org.owner.session, tenant: org.tenant }
    )
    /** Summaries by id. */
    const byId = new Map(
      (listed.body.output.items as { id: string; monorepo?: unknown }[]).map((w) => [w.id, w])
    )
    expect(byId.get('mono')?.monorepo).toEqual({ scope: 'acme', packageManager: 'bun' })
    expect(byId.get('shop')?.monorepo).toBeUndefined()
  })

  it('scaffold projects as packages that carry the scope and leave the root files out', async () => {
    /** Fixture. */
    const org = await monoOrg()
    expect((await scaffold(org, 'mono', 'web', {})).status).toBe(200)
    /** Package files. */
    const files = await filesOf(org, 'mono', 'web')
    /** Package manifest. */
    const pkg = JSON.parse(files.get('package.json') ?? '{}')
    expect(pkg.name).toBe('@acme/web')
    expect(pkg.packageManager).toBeUndefined()
    expect(pkg.devDependencies).not.toHaveProperty('oxlint')
    expect(pkg.scripts.prepare).toBeUndefined()
    expect(pkg.repository).toEqual({
      type: 'git',
      url: MONOREPO.repository,
      directory: 'packages/web'
    })
    for (const rootFile of [
      '.npmrc',
      '.gitconfig',
      'bunfig.toml',
      '.oxlintrc.json',
      '.oxfmtrc.json'
    ])
      expect(files.has(rootFile), rootFile).toBe(false)
    expect(JSON.parse(files.get('tsconfig.json') ?? '{}').compilerOptions.paths).toEqual({
      '@/*': ['./src/*']
    })
  })

  it('refuse package-level copies of settings the monorepo root owns', async () => {
    /** Fixture. */
    const org = await monoOrg()
    for (const [index, extra] of [
      { packageScope: 'other' },
      { packageManager: 'pnpm' },
      { registries: [] },
      { gitConfig: [] }
    ].entries()) {
      /** Refused scaffold. */
      const answer = await scaffold(org, 'mono', `owned-${index}`, extra)
      expect(answer.status, JSON.stringify(extra)).toBe(422)
      expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
    }
  })

  it('render the root files from the workspace settings', async () => {
    /** Fixture. */
    const org = await monoOrg()
    /** Root answer. */
    const root = await org.h.request('GET', `/t/${org.tenant}/w/mono/monorepo`, undefined, {
      session: org.owner.session
    })
    expect(root.status).toBe(200)
    /** Root files by path. */
    const files = new Map(
      (root.body.files as { path: string; text: string }[]).map((f) => [f.path, f.text])
    )
    /** Root manifest. */
    const pkg = JSON.parse(files.get('package.json') ?? '{}')
    expect(pkg.private).toBe(true)
    expect(pkg.workspaces).toEqual(['packages/*'])
    expect(pkg.packageManager).toBe('bun@1.4.5')
    expect(pkg.devDependencies).toHaveProperty('oxlint')
    expect(pkg.scripts.typecheck).toBe("bun run --filter '*' typecheck")
    expect(pkg.scripts.prepare).toContain('include.path')
    expect(files.has('.npmrc')).toBe(false)
    expect(files.get('bunfig.toml')).toBe(
      '[install.scopes]\n"@acme" = { url = "https://npm.acme.dev/", token = "$ACME_NPM_TOKEN" }\n\n[fmt]\nsemi = false\nsingleQuote = true\ntrailingComma = "none"\nendOfLine = "lf"\n'
    )
    expect(files.get('.gitconfig')).toBe('[core]\n\tautocrlf = false\n')
    expect(files.has('.oxlintrc.json')).toBe(true)
    /** A workspace that is not a monorepo has no root. */
    const none = await org.h.request('GET', `/t/${org.tenant}/w/shop/monorepo`, undefined, {
      session: org.owner.session
    })
    expect(none.status).toBe(200)
    expect(none.body.files).toEqual([])
  })

  it('refuse settings the root cannot hold', async () => {
    /** Fixture. */
    const org = await monoOrg()
    for (const [index, monorepo] of [
      { ...MONOREPO, packageManager: 'pnpm' },
      { ...MONOREPO, packageManager: 'npm', formatter: 'oxfmt', typeChecker: 'tsc' },
      { ...MONOREPO, registries: [{ url: 'ftp://x' }] },
      { ...MONOREPO, gitConfig: [{ key: 'bad key', value: '1' }] },
      { ...MONOREPO, pathAliases: [{ pattern: '@/*', target: '../out' }] }
    ].entries()) {
      /** Refused creation. */
      const answer = await org.h.call(
        'org.createWorkspace',
        { idempotencyKey: key(), id: `bad-${index}`, title: 'Bad', monorepo },
        { session: org.owner.session, tenant: org.tenant }
      )
      expect(answer.status, JSON.stringify(monorepo)).toBe(422)
      expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
    }
  })
})

describe('projects of a workspace that is not a monorepo', () => {
  it('are their own app, named by their own scope or by their id alone', async () => {
    /** Fixture with workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    expect((await scaffold(org, 'shop', 'plain', {})).status).toBe(200)
    expect((await scaffold(org, 'shop', 'scoped', { packageScope: 'brand' })).status).toBe(200)
    /** Unscoped manifest. */
    const plain = JSON.parse((await filesOf(org, 'shop', 'plain')).get('package.json') ?? '{}')
    /** Scoped manifest. */
    const scoped = JSON.parse((await filesOf(org, 'shop', 'scoped')).get('package.json') ?? '{}')
    expect(plain.name).toBe('plain')
    expect(plain.packageManager).toBe('pnpm@12.11.2')
    expect(scoped.name).toBe('@brand/scoped')
  })
})
