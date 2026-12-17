/**
 * The new-project wizard sets a project's toolchain when it applies the scaffold: the package
 * manager pinned in `package.json`, oxlint and oxfmt with their scripts, dev dependencies and
 * config files, and the path aliases of `tsconfig.json`; with bun, its built-in formatter and type
 * checker; the project's package registries (`.npmrc`) and git settings (`.gitconfig`). Left out,
 * each keeps its default; a choice the platform does not offer is refused.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { codeOf, Org } from './org.ts'

/** Open fixtures closed after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Tree listing entry. */
type ITreeEntry = { readonly path: string; readonly hash: string }

/** Paths and blob hashes of project `project` in workspace `shop`. */
async function treeOf(org: Org, project: string): Promise<readonly ITreeEntry[]> {
  /** Tree listing. */
  const tree = await org.h.request('GET', `/t/${org.tenant}/w/shop/p/${project}/tree`, undefined, {
    session: org.owner.session
  })
  return tree.body.files as ITreeEntry[]
}

/** Text of file `path` of project `project`. */
async function textOf(org: Org, project: string, path: string): Promise<string> {
  /** Entry of the file. */
  const entry = (await treeOf(org, project)).find((f) => f.path === path)
  expect(entry, path).toBeDefined()
  /** Blob answer. */
  const blob = await org.h.request(
    'GET',
    `/t/${org.tenant}/w/shop/p/${project}/tree/blobs/${encodeURIComponent(entry?.hash ?? '')}`,
    undefined,
    { session: org.owner.session }
  )
  return blob.text
}

/** Parsed JSON file `path` of project `project`. */
async function jsonOf(org: Org, project: string, path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await textOf(org, project, path)) as Record<string, unknown>
}

/** Creates project `id` and applies the scaffold with `toolchain` added to the console's input. */
async function scaffold(org: Org, id: string, toolchain: Record<string, unknown>) {
  await org.ok('org.createProject', { id, title: id, preset: 'admin' })
  return org.h.request(
    'POST',
    `/t/${org.tenant}/w/shop/p/${id}/cmd/project.applyScaffold`,
    {
      input: {
        presetId: 'admin',
        projectKind: 'app',
        themeStrategy: { mode: 'hybrid', entryCss: 'root.css' },
        ...toolchain
      }
    },
    { session: org.owner.session }
  )
}

describe('project toolchain from the new-project wizard', () => {
  it('pins the chosen package manager, keeps oxlint, drops oxfmt and writes the aliases', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Scaffold answer. */
    const answer = await scaffold(org, 'tooled', {
      packageManager: 'bun',
      lint: true,
      format: false,
      pathAliases: { '@/*': './*' }
    })
    expect(answer.status).toBe(200)
    /** Written manifest. */
    const pkg = await jsonOf(org, 'tooled', 'package.json')
    expect(pkg.packageManager).toBe('bun@1.4.5')
    expect(pkg.engines).toMatchObject({ bun: '>=1.4.5' })
    expect(pkg.engines).not.toHaveProperty('pnpm')
    expect(pkg.scripts).toHaveProperty('lint')
    expect(pkg.scripts).not.toHaveProperty('fmt')
    expect(pkg.devDependencies).toHaveProperty('oxlint')
    expect(pkg.devDependencies).not.toHaveProperty('oxfmt')
    /** Written file paths. */
    const paths = (await treeOf(org, 'tooled')).map((f) => f.path)
    expect(paths).toContain('.oxlintrc.json')
    expect(paths).not.toContain('.oxfmtrc.json')
    /** Written TypeScript config. */
    const tsconfig = await jsonOf(org, 'tooled', 'tsconfig.json')
    expect(tsconfig.compilerOptions).toMatchObject({ paths: { '@/*': ['./*'] } })
  })

  it('defaults to pnpm with oxlint, oxfmt and no aliases', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    expect((await scaffold(org, 'plain', {})).status).toBe(200)
    /** Written manifest. */
    const pkg = await jsonOf(org, 'plain', 'package.json')
    expect(pkg.packageManager).toBe('pnpm@12.11.2')
    expect(pkg.scripts).toMatchObject({ lint: expect.any(String), fmt: expect.any(String) })
    expect(pkg.devDependencies).toMatchObject({
      oxlint: expect.any(String),
      oxfmt: expect.any(String)
    })
    /** Written file paths. */
    const paths = (await treeOf(org, 'plain')).map((f) => f.path)
    expect(paths).toEqual(expect.arrayContaining(['.oxlintrc.json', '.oxfmtrc.json']))
    /** Written TypeScript config. */
    const tsconfig = await jsonOf(org, 'plain', 'tsconfig.json')
    expect(tsconfig.compilerOptions).not.toHaveProperty('paths')
  })

  it('refuses a package manager the platform does not offer', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Answer for an unknown package manager. */
    const answer = await scaffold(org, 'odd', { packageManager: 'cargo' })
    expect(answer.status).toBe(422)
    expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
  })

  it('uses bun fmt and bun check for a bun project when asked', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Scaffold answer. */
    const answer = await scaffold(org, 'bunny', {
      packageManager: 'bun',
      format: true,
      formatter: 'bun',
      typeChecker: 'bun'
    })
    expect(answer.status).toBe(200)
    /** Written manifest. */
    const pkg = await jsonOf(org, 'bunny', 'package.json')
    expect(pkg.scripts).toMatchObject({ fmt: 'bun fmt src test', typecheck: 'bun check' })
    expect(pkg.devDependencies).not.toHaveProperty('oxfmt')
    /** Written file paths. */
    const paths = (await treeOf(org, 'bunny')).map((f) => f.path)
    expect(paths).not.toContain('.oxfmtrc.json')
    expect(await textOf(org, 'bunny', 'bunfig.toml')).toBe(
      '[fmt]\nsemi = false\nsingleQuote = true\ntrailingComma = "none"\nendOfLine = "lf"\n'
    )
  })

  it('refuses the bun tools for a project that does not use bun', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Answer for bun fmt under pnpm. */
    const answer = await scaffold(org, 'mixed', { packageManager: 'pnpm', formatter: 'bun' })
    expect(answer.status).toBe(422)
    expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
  })

  it('type-checks with oxlint when asked, through tsgolint and without a second checker', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Scaffold answer. */
    const answer = await scaffold(org, 'oxchecked', { lint: true, typeChecker: 'oxlint' })
    expect(answer.status).toBe(200)
    /** Written manifest. */
    const pkg = await jsonOf(org, 'oxchecked', 'package.json')
    expect(pkg.scripts).toMatchObject({ typecheck: 'oxlint --type-aware --type-check' })
    expect(pkg.devDependencies).toMatchObject({
      oxlint: expect.any(String),
      'oxlint-tsgolint': expect.any(String)
    })
  })

  it('refuses oxlint type checking for a project that does not lint with oxlint', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Answer for the oxlint checker without oxlint. */
    const answer = await scaffold(org, 'nolint', { lint: false, typeChecker: 'oxlint' })
    expect(answer.status).toBe(422)
    expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
  })

  it('writes the registries of a bun project to bunfig.toml beside its formatter, not to .npmrc', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Scaffold answer. */
    const answer = await scaffold(org, 'bunreg', {
      packageManager: 'bun',
      formatter: 'bun',
      registries: [
        { url: 'https://registry.npmmirror.com/' },
        { scope: '@acme', url: 'https://npm.acme.dev/repo', tokenEnv: 'ACME_NPM_TOKEN' }
      ]
    })
    expect(answer.status).toBe(200)
    expect(await textOf(org, 'bunreg', 'bunfig.toml')).toBe(
      [
        '[install]',
        'registry = "https://registry.npmmirror.com/"',
        '',
        '[install.scopes]',
        '"@acme" = { url = "https://npm.acme.dev/repo/", token = "$ACME_NPM_TOKEN" }',
        '',
        '[fmt]',
        'semi = false',
        'singleQuote = true',
        'trailingComma = "none"',
        'endOfLine = "lf"',
        ''
      ].join('\n')
    )
    /** Written file paths. */
    const paths = (await treeOf(org, 'bunreg')).map((f) => f.path)
    expect(paths).not.toContain('.npmrc')
  })

  it('writes the package registries to .npmrc, tokens only as environment variables', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Scaffold answer. */
    const answer = await scaffold(org, 'private', {
      registries: [
        { url: 'https://registry.npmmirror.com/' },
        { scope: '@acme', url: 'https://npm.acme.dev/repo', tokenEnv: 'ACME_NPM_TOKEN' }
      ]
    })
    expect(answer.status).toBe(200)
    expect(await textOf(org, 'private', '.npmrc')).toBe(
      [
        'registry=https://registry.npmmirror.com/',
        '@acme:registry=https://npm.acme.dev/repo/',
        '//npm.acme.dev/repo/:_authToken=${ACME_NPM_TOKEN}',
        ''
      ].join('\n')
    )
  })

  it('refuses a registry that is not an http(s) address or a token that is not a variable name', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    for (const [index, registries] of [
      [{ url: 'file:///etc' }],
      [{ scope: '@acme', url: 'https://npm.acme.dev/', tokenEnv: 'npm_abc123secret' }],
      [{ url: 'https://a.dev/' }, { url: 'https://b.dev/' }]
    ].entries()) {
      /** Answer for the bad registries. */
      const answer = await scaffold(org, `bad-${index}`, { registries })
      expect(answer.status, JSON.stringify(registries)).toBe(422)
      expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
    }
  })

  it('writes the git settings to .gitconfig and includes it on install', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Scaffold answer. */
    const answer = await scaffold(org, 'gitted', {
      gitConfig: [
        { key: 'core.autocrlf', value: 'false' },
        { key: 'pull.rebase', value: 'true' },
        { key: 'core.eol', value: 'lf' },
        { key: 'branch.main.mergeoptions', value: '--ff-only' }
      ]
    })
    expect(answer.status).toBe(200)
    expect(await textOf(org, 'gitted', '.gitconfig')).toBe(
      [
        '[core]',
        '\tautocrlf = false',
        '\teol = lf',
        '[pull]',
        '\trebase = true',
        '[branch "main"]',
        '\tmergeoptions = --ff-only',
        ''
      ].join('\n')
    )
    /** Written manifest. */
    const pkg = await jsonOf(org, 'gitted', 'package.json')
    expect(String((pkg.scripts as Record<string, string>).prepare)).toContain('include.path')
  })

  it('refuses a git setting whose key is not section.name', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Answer for a key without a section. */
    const answer = await scaffold(org, 'badgit', { gitConfig: [{ key: 'autocrlf', value: 'x' }] })
    expect(answer.status).toBe(422)
    expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
  })
})
