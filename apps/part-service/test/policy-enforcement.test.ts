/**
 * A policy material is a rule the platform keeps, not a note: a project of its scope cannot take a
 * plugin the policy leaves out, and a build reaches production only when the required checks hold
 * and, where the policy asks for it, when another administrator approved that very build. Policies
 * of all scopes above a project apply together, so a lower one adds limits and never lifts any.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import type { IAnswer } from './identity/harness.ts'
import { codeOf, key, NOTE, Org, type IUser } from './org.ts'

/** Open fixtures closed after each test. */
const open: Org[] = []

/** Scope a policy is saved at. */
type IAt = { readonly workspace?: string; readonly project?: string }

/** One reason a release is refused. */
type IBlocker = {
  readonly code: string
  readonly policy?: string
  readonly check?: string
  readonly plugin?: string
}

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Fresh fixture with workspaces `shop` and `ops`, and project `site` in `shop`. */
async function fixture(): Promise<Org> {
  const org = await Org.open()
  open.push(org)
  return org
}

/** Sends tenant command `name`. */
function tenantCommand(org: Org, name: string, input: object, who = org.owner): Promise<IAnswer> {
  return org.h.request('POST', `/t/${org.tenant}/cmd/${name}`, { input }, { session: who.session })
}

/** Sends workspace command `name` of workspace `shop`. */
function shopCommand(org: Org, name: string, input: object, who = org.owner): Promise<IAnswer> {
  return org.h.request(
    'POST',
    `/t/${org.tenant}/w/shop/cmd/${name}`,
    { input },
    { session: who.session }
  )
}

/** Saves policy `name` with `rules` at `at`, the organization by default. */
function savePolicy(org: Org, name: string, rules: object, at: IAt = {}): Promise<IAnswer> {
  const scope =
    at.project !== undefined ? 'project' : at.workspace !== undefined ? 'workspace' : 'org'
  return tenantCommand(org, 'governance.upsert', {
    id: name,
    kind: 'policy',
    scope,
    ...at,
    name,
    source: JSON.stringify(rules)
  })
}

/** Saves a policy that must be accepted. */
async function policy(org: Org, name: string, rules: object, at?: IAt): Promise<void> {
  const answer = await savePolicy(org, name, rules, at)
  expect(answer.status, answer.text).toBe(200)
}

/** Request on project `project` of workspace `shop`. */
function onProject(
  org: Org,
  method: string,
  path: string,
  body?: object,
  options: { readonly project?: string; readonly who?: IUser } = {}
): Promise<IAnswer> {
  return org.h.request(
    method,
    `/t/${org.tenant}/w/shop/p/${options.project ?? 'site'}/${path}`,
    body,
    { session: (options.who ?? org.owner).session }
  )
}

/** Pushes `files` on top of revision `base`. */
async function push(org: Org, base: number, files: Readonly<Record<string, string>>) {
  const changes = Object.entries(files).map(([path, content]) => ({ path, content }))
  const answer = await onProject(org, 'PUT', 'tree', { base, changes })
  expect(answer.status, answer.text).toBe(200)
}

/** Builds the project head and answers the build id. */
async function build(org: Org, project = 'site'): Promise<string> {
  const answer = await onProject(org, 'POST', 'builds', {}, { project })
  expect(answer.status, answer.text).toBe(200)
  return (answer.body.build as { id: string }).id
}

/** Publishes build `buildId` to `env`. */
function publish(org: Org, env: string, buildId: string, project = 'site'): Promise<IAnswer> {
  return onProject(org, 'POST', `env/${env}/publish`, { buildId }, { project })
}

/** Refusals of `answer`, which must be a policy refusal. */
function blockersOf(answer: IAnswer): readonly IBlocker[] {
  expect(answer.status, answer.text).toBe(403)
  expect(codeOf(answer)).toBe(PartCatalogErrorCode.policyRefused)
  return (answer.body.blockers as readonly (IBlocker & { readonly title?: { zh: string } })[]).map(
    ({ title, ...blocker }) => {
      // Whatever a person has to act on is named in their language, not by id alone.
      if (blocker.plugin !== undefined || blocker.check !== undefined)
        expect(title?.zh).toMatch(/\S/)
      return blocker
    }
  )
}

/** Project `site` with one revision that builds without findings. */
async function siteWithBuild(): Promise<{ readonly org: Org; readonly buildId: string }> {
  const org = await fixture()
  await push(org, 0, { 'part.project.json': '{"org":"x","project":"site"}' })
  return { org, buildId: await build(org) }
}

/** Saves a preset enabling `plugins` and creates project `app` from it. */
async function createFromPreset(org: Org, plugins: readonly string[]): Promise<IAnswer> {
  const saved = await tenantCommand(org, 'preset.create', {
    id: 'kit',
    name: 'Kit',
    defaultPlugins: plugins
  })
  expect(saved.status, saved.text).toBe(200)
  return org.cmd('org.createProject', {
    idempotencyKey: key(),
    id: 'app',
    title: 'App',
    preset: 'kit'
  })
}

describe('values a policy may hold', () => {
  it('are offered with a name and a purpose in both languages', async () => {
    const org = await fixture()
    const answer = await tenantCommand(org, 'policy.options', {})
    expect(answer.status, answer.text).toBe(200)
    const { groups, checks, productionEnvironments } = answer.body.output
    expect(groups.map((group: { id: string }) => group.id)).toContain('state')
    expect(productionEnvironments).toEqual(['prod'])
    expect(checks.map((check: { id: string }) => check.id)).toEqual([
      'noWarnings',
      'stagedFirst',
      'latestRevision'
    ])
    for (const check of checks) {
      expect(check.title.zh).toMatch(/[一-龥]/)
      expect(check.description.zh).toMatch(/[一-龥]/)
      expect(check.description.en).not.toBe('')
    }
  })

  it('are refused when nothing could ever enforce them', async () => {
    const org = await fixture()
    for (const [field, rules] of [
      ['allowedIntegrations', { allowedIntegrations: ['slack'] }],
      ['requiredChecks', { requiredChecks: ['looks-good'] }]
    ] as const) {
      const answer = await savePolicy(org, 'bad', rules)
      expect(answer.status, field).toBe(422)
      expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
      expect(answer.text).toContain(field)
    }
  })
})

describe('plugins a policy allows', () => {
  it('limit which project a preset can start', async () => {
    const org = await fixture()
    await policy(org, 'plugins', { allowedIntegrations: ['store-zustand'] })
    const refused = await createFromPreset(org, ['store-jotai'])
    expect(blockersOf(refused)).toEqual([
      { code: 'pluginNotAllowed', plugin: 'store-jotai', policy: 'plugins' }
    ])
    const { items } = await org.read('org.listProjects', {})
    expect(items.map((item: { id: string }) => item.id)).not.toContain('app')
  })

  it('limit what a project can enable and release', async () => {
    const org = await fixture()
    const created = await createFromPreset(org, ['store-jotai'])
    expect(created.status, created.text).toBe(200)
    const buildId = await build(org, 'app')
    await policy(org, 'plugins', { allowedIntegrations: ['store-zustand'] })

    const enabled = await onProject(
      org,
      'POST',
      'integrations',
      { action: 'enable', integration: 'echarts' },
      { project: 'app' }
    )
    expect(blockersOf(enabled)).toEqual([
      { code: 'pluginNotAllowed', plugin: 'chart-echarts', policy: 'plugins' }
    ])
    const allowed = await onProject(
      org,
      'POST',
      'integrations',
      { action: 'enable', integration: 'zustand' },
      { project: 'app' }
    )
    expect(allowed.status, allowed.text).toBe(200)
    expect(blockersOf(await publish(org, 'staging', buildId, 'app'))).toEqual([
      { code: 'pluginNotAllowed', plugin: 'store-jotai', policy: 'plugins' }
    ])
  })

  it('are limited by every scope together, and an empty list limits nothing', async () => {
    const org = await fixture()
    await policy(org, 'company', { allowedIntegrations: ['store-zustand', 'store-jotai'] })
    await policy(org, 'shop', { allowedIntegrations: ['store-zustand'] }, { workspace: 'shop' })
    await policy(org, 'open', { allowedIntegrations: [] }, { workspace: 'shop' })
    await policy(org, 'ops', { allowedIntegrations: ['motion'] }, { workspace: 'ops' })
    expect(blockersOf(await createFromPreset(org, ['store-jotai']))).toEqual([
      { code: 'pluginNotAllowed', plugin: 'store-jotai', policy: 'shop' }
    ])
  })
})

describe('checks a policy requires', () => {
  it('hold a build back from production until it has been on staging', async () => {
    const { org, buildId } = await siteWithBuild()
    await policy(org, 'release', { requiredChecks: ['stagedFirst'] })
    expect(blockersOf(await publish(org, 'prod', buildId))).toEqual([
      { code: 'checkFailed', check: 'stagedFirst', policy: 'release' }
    ])
    expect((await publish(org, 'staging', buildId)).status).toBe(200)
    expect((await publish(org, 'prod', buildId)).status).toBe(200)
  })

  it('hold back a build that is behind the project', async () => {
    const { org, buildId } = await siteWithBuild()
    await policy(org, 'release', { requiredChecks: ['latestRevision'] })
    await push(org, 1, { 'notes.md': 'later' })
    await publish(org, 'dev', buildId)
    const promoted = await onProject(org, 'POST', 'env/prod/promote', { from: 'dev' })
    expect(blockersOf(promoted)).toEqual([
      { code: 'checkFailed', check: 'latestRevision', policy: 'release' }
    ])
    expect((await publish(org, 'prod', await build(org))).status).toBe(200)
  })

  it('hold back a build whose metadata check warned', async () => {
    const { org, buildId } = await siteWithBuild()
    await policy(org, 'release', { requiredChecks: ['noWarnings'] })
    await push(org, 1, {
      'stores/ui.ts':
        "import { defineStore } from '@migaia/part-host'\nexport const initial = { tab: 'all' }\nexport default defineStore({ initial: 'initial' })\n",
      'effects/idle.ts':
        "import { defineEffect } from '@migaia/part-host'\nexport function runIdle(): void {}\nexport default defineEffect({ run: 'runIdle', reads: ['ui'], writes: [], resources: [] })\n"
    })
    const warned = await build(org)
    expect(blockersOf(await publish(org, 'prod', warned))).toEqual([
      { code: 'checkFailed', check: 'noWarnings', policy: 'release' }
    ])
    expect((await publish(org, 'prod', buildId)).status).toBe(200)
  })

  it('also stop a release without a build and a one-step build and publish', async () => {
    const { org } = await siteWithBuild()
    await policy(org, 'release', { requiredChecks: ['stagedFirst'] })
    const released = await org.cmd('release.publish', {
      idempotencyKey: key(),
      project: 'site',
      env: 'prod',
      note: NOTE
    })
    expect(blockersOf(released)).toEqual([{ code: 'noCheckedBuild', policy: 'release' }])
    expect(blockersOf(await onProject(org, 'PUT', 'env/prod', {}))).toHaveLength(1)
    const enqueued = await shopCommand(org, 'build.enqueue', { project: 'site', env: 'prod' })
    expect(blockersOf(enqueued)).toHaveLength(1)
  })
})

describe('approval a policy requires', () => {
  /** A build waiting for production under a policy that asks for approval, and a second admin. */
  async function waiting() {
    const { org, buildId } = await siteWithBuild()
    await policy(org, 'release', { requireShipApproval: true })
    const admin = await org.member('admin@x.io', [
      { scope: { workspace: 'shop' }, access: 'admin' }
    ])
    return { org, buildId, admin }
  }

  /** Asks for approval of `buildId`. */
  function ask(org: Org, buildId: string, who = org.owner): Promise<IAnswer> {
    return shopCommand(
      org,
      'delivery.requestApproval',
      { project: 'site', env: 'prod', buildId, note: 'autumn sale' },
      who
    )
  }

  /** Decides on `buildId`. */
  function decide(org: Org, buildId: string, approved: boolean, who: IUser): Promise<IAnswer> {
    return shopCommand(
      org,
      'delivery.decideApproval',
      { project: 'site', env: 'prod', buildId, approved, note: 'seen' },
      who
    )
  }

  it('lets exactly the approved build into production', async () => {
    const { org, buildId, admin } = await waiting()
    expect(blockersOf(await publish(org, 'prod', buildId))).toEqual([
      { code: 'approvalNeeded', policy: 'release' }
    ])
    expect((await publish(org, 'staging', buildId)).status).toBe(200)
    expect((await ask(org, buildId)).status).toBe(200)
    expect(blockersOf(await publish(org, 'prod', buildId))).toEqual([
      { code: 'approvalPending', policy: 'release' }
    ])
    const approved = await decide(org, buildId, true, admin)
    expect(approved.status, approved.text).toBe(200)
    expect((await publish(org, 'prod', buildId)).status).toBe(200)
    const other = await build(org)
    expect(blockersOf(await publish(org, 'prod', other))).toEqual([
      { code: 'approvalNeeded', policy: 'release' }
    ])
  })

  it('is given by another administrator, never by who asked', async () => {
    const { org, buildId } = await waiting()
    const writer = await org.member('writer@x.io', [
      { scope: { workspace: 'shop' }, access: 'write' }
    ])
    await ask(org, buildId)
    const own = await decide(org, buildId, true, org.owner)
    expect(blockersOf(own)).toEqual([{ code: 'ownRequest' }])
    const plain = await decide(org, buildId, true, writer)
    expect(codeOf(plain)).toBe(PartCatalogErrorCode.authForbidden)
  })

  it('can be refused and asked for again', async () => {
    const { org, buildId, admin } = await waiting()
    await ask(org, buildId)
    await decide(org, buildId, false, admin)
    expect(blockersOf(await publish(org, 'prod', buildId))).toEqual([
      { code: 'approvalRejected', policy: 'release' }
    ])
    expect((await ask(org, buildId)).status).toBe(200)
    expect((await decide(org, buildId, true, admin)).status).toBe(200)
    expect((await publish(org, 'prod', buildId)).status).toBe(200)
  })

  it('is decided once, and only after someone asked', async () => {
    const { org, buildId, admin } = await waiting()
    expect((await decide(org, buildId, true, admin)).status).toBe(404)
    expect((await ask(org, buildId)).status).toBe(200)
    expect((await decide(org, buildId, true, admin)).status).toBe(200)
    expect((await decide(org, buildId, false, admin)).status).toBe(404)
    expect((await ask(org, 'b-missing')).status).toBe(404)
  })

  it('does not stand in the way of a rollback', async () => {
    const { org, buildId } = await siteWithBuild()
    await publish(org, 'prod', buildId)
    await publish(org, 'prod', await build(org))
    await policy(org, 'release', { requireShipApproval: true })
    const rolled = await onProject(org, 'POST', 'env/prod/rollback')
    expect(rolled.status, rolled.text).toBe(200)
    expect(rolled.body.buildId).toBe(buildId)
  })

  it('shows in the build list, with who may decide', async () => {
    const { org, buildId, admin } = await waiting()
    await ask(org, buildId)
    const list = async (who: IUser) =>
      (await shopCommand(org, 'delivery.listBuilds', { project: 'site' }, who)).body.output.gate
    expect(await list(admin)).toMatchObject({
      env: 'prod',
      canDecide: true,
      blockers: { [buildId]: [{ code: 'approvalPending', policy: 'release' }] },
      approvals: {
        [buildId]: { status: 'requested', requestedBy: org.owner.id, note: 'autumn sale' }
      }
    })
    const reader = await org.member('reader@x.io', [
      { scope: { workspace: 'shop' }, access: 'read' }
    ])
    expect(await list(reader)).toMatchObject({ canDecide: false })
  })

  it('is kept in the audit trail', async () => {
    const { org, buildId, admin } = await waiting()
    await ask(org, buildId)
    await decide(org, buildId, true, admin)
    const trail = await tenantCommand(org, 'audit.list', { project: 'site' })
    const commands = (trail.body.items as { command?: string }[]).map((entry) => entry.command)
    expect(commands).toContain('delivery.requestApproval')
    expect(commands).toContain('delivery.decideApproval')
  })
})
