import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { APP, removeData, startCatalog, type ICatalog } from '../support.ts'
import { codeOf, Harness, key } from './harness.ts'

/** Entry of the service. */
const MAIN = join(APP, 'src', 'main.ts')

/** Directories and services to clean up. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** A fresh data directory. */
function dataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-cli-'))
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** Runs the CLI synchronously. */
function run(args: string[], input?: string) {
  return spawnSync('bun', [MAIN, ...args], {
    encoding: 'utf8',
    ...(input === undefined ? {} : { input })
  })
}

/** Starts a service and registers its cleanup. */
async function started(extra: string[]): Promise<ICatalog> {
  const catalog = await startCatalog(extra)
  cleanups.push(async () => {
    await catalog.stop()
    removeData(catalog)
  })
  return catalog
}

describe('serve configuration', () => {
  it('requires a console origin, valid origins and durations', () => {
    const data = dataDir()
    expect(run(['serve', '--data', data, '--port', '0']).status).toBe(2)
    for (const bad of [
      ['--app-origin', 'console=http://localhost:5176', '--app-origin', 'editor=ftp://x'],
      ['--app-origin', 'console=http://localhost:5176', '--invite-ttl', '0s'],
      ['--app-origin', 'console=http://localhost:5176', '--invite-ttl', '31d'],
      ['--app-origin', 'console=http://localhost:5176', '--reset-ttl', '25h'],
      ['--app-origin', 'console=http://localhost:5176', '--reset-ttl', '7x']
    ])
      expect(run(['serve', '--data', data, '--port', '0', ...bad]).status).toBe(2)
  })

  it('answers editor.launch with COMMAND_UNKNOWN when no editor origin is registered', async () => {
    const h = await Harness.open({ editor: false })
    cleanups.push(() => h.close())
    const { id, session } = await h.signup('a@x.io')
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'S' },
      { session, tenant: id }
    )
    h.facts.set(id, 'shop', { id: 'p1', createdBy: id, state: 'active' })
    expect(
      codeOf(
        await h.call('editor.launch', { project: 'p1' }, { session, tenant: id, workspace: 'shop' })
      )
    ).toBe('COMMAND_UNKNOWN')
  })

  it('prints an app client credential once and stores only its hash', () => {
    const data = dataDir()
    const printed = run(['app-client', 'create', '--data', data, '--app', 'editor']).stdout.trim()
    expect(printed).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(readFileSync(join(data, 'catalog.sqlite')).includes(Buffer.from(printed))).toBe(false)
    expect(run(['app-client', 'create', '--data', data, '--app', 'other']).status).toBe(2)
  })

  it('applies short link lifetimes from flags', async () => {
    const catalog = await started(['--dev', '--invite-ttl', '2s', '--reset-ttl', '2s'])
    const signup = await fetch(`${catalog.url}/cmd/auth.signup`, {
      method: 'POST',
      headers: { origin: 'http://localhost:5176', 'content-type': 'application/json' },
      body: JSON.stringify({
        input: { email: 't@x.io', displayName: 'T', password: 'correct horse battery' }
      })
    })
    const session = signup.headers.get('ts-session-set') as string
    const userId = ((await signup.json()) as { output: { user: { id: string } } }).output.user.id
    await fetch(`${catalog.url}/t/${userId}/cmd/org.invite`, {
      method: 'POST',
      headers: {
        origin: 'http://localhost:5176',
        'content-type': 'application/json',
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({
        input: { idempotencyKey: key(), invites: [{ email: 'inv@x.io', role: 'member' }] }
      })
    })
    await fetch(`${catalog.url}/cmd/auth.requestPasswordReset`, {
      method: 'POST',
      headers: { origin: 'http://localhost:5176', 'content-type': 'application/json' },
      body: JSON.stringify({ input: { email: 't@x.io' } })
    })
    const outbox = await fetch(`${catalog.url}/cmd/dev.outbox`, {
      method: 'POST',
      headers: {
        origin: 'http://localhost:5176',
        'content-type': 'application/json',
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({ input: {} })
    })
    const items = ((await outbox.json()) as { output: { items: { kind: string; link: string }[] } })
      .output.items
    const inviteLink = items.find((item) => item.kind === 'invite')?.link as string
    const resetLink = items.find((item) => item.kind === 'reset')?.link as string
    await new Promise((resolve) => setTimeout(resolve, 2500))
    const inviteInfo = await fetch(`${catalog.url}/cmd/auth.inviteInfo`, {
      method: 'POST',
      headers: { origin: 'http://localhost:5176', 'content-type': 'application/json' },
      body: JSON.stringify({ input: { token: inviteLink.split('/invite/')[1] } })
    })
    expect(((await inviteInfo.json()) as { output: { status: string } }).output.status).toBe(
      'expired'
    )
    const reset = await fetch(`${catalog.url}/cmd/auth.resetPassword`, {
      method: 'POST',
      headers: { origin: 'http://localhost:5176', 'content-type': 'application/json' },
      body: JSON.stringify({
        input: { token: resetLink.split('/reset/')[1], password: 'another password' }
      })
    })
    expect(((await reset.json()) as { error: { code: string } }).error.code).toBe(
      'RESET_LINK_INVALID'
    )
  })
})

describe('bootstrap', () => {
  it('creates the first user from standard input and refuses a second run', async () => {
    const data = dataDir()
    const first = run(
      ['bootstrap', '--data', data, '--email', 'root@x.io', '--name', 'Root'],
      'correct horse battery\n'
    )
    expect(first.status).toBe(0)
    const printed = JSON.parse(first.stdout) as { user: string; tenant: string }
    expect(printed.user).toBe(printed.tenant)
    expect(first.stdout).not.toContain('correct horse battery')
    const again = run(
      ['bootstrap', '--data', data, '--email', 'b@x.io', '--name', 'B'],
      'correct horse battery\n'
    )
    expect(again.status).toBe(1)
    expect(again.stderr).toContain('BOOTSTRAP_REJECTED')
    const team = dataDir()
    const withTenant = run(
      [
        'bootstrap',
        '--data',
        team,
        '--email',
        'root@x.io',
        '--name',
        'Root',
        '--tenant-name',
        'Acme'
      ],
      'correct horse battery\n'
    )
    expect(withTenant.status).toBe(0)
    const catalog = await started([])
    const exit = await fetch(`${catalog.url}/cmd/org.bootstrap`, {
      method: 'POST',
      headers: { origin: 'http://localhost:5176', 'content-type': 'application/json' },
      body: JSON.stringify({ input: {} })
    })
    expect(((await exit.json()) as { error: { code: string } }).error.code).toBe('COMMAND_UNKNOWN')
  })
})
