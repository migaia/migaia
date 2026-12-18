/**
 * Acceptance A11 (browser scan) — every control of the dev editor belongs to a leaf node.
 *
 * The real catalog and the editor in dev mode run; a fresh user opens a new admin project in the
 * editor. In the editor document (not the preview frame), every button, input, select, textarea,
 * tab and draggable element sits inside an element marked with `data-address`, and the nearest such
 * element names a page node that has no children in the editor metadata: a control is never owned
 * by a container, so an agent that edits the addressed node edits the control itself.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from 'playwright'
import { afterAll, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Monorepo root. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** Real `part-service` CLI entry. */
const CATALOG_MAIN = join(REPO_ROOT, 'apps', 'part-service', 'src', 'main.ts')

/** Editor page metadata the scan checks against. */
const EDITOR_PAGE = join(REPO_ROOT, 'apps', 'part-editor', 'metadata', 'pages', 'editor.json')

/** Console origin the catalog accepts; no console runs, the test calls the catalog directly. */
const CONSOLE_ORIGIN = 'http://127.0.0.1:5173'

/** Selector of the elements a user operates. */
const CONTROLS = 'button, input, select, textarea, [role="tab"], [draggable="true"]'

/** Work to undo after the file, last first. */
const cleanups: (() => Promise<void> | void)[] = []

/** Shared headless Chromium. */
let browser: Browser | undefined

afterAll(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
  await browser?.close()
})

/** Ids of the nodes below `tree` that own children, slots or a row template. */
function containerIds(tree: unknown, out: Set<string>): Set<string> {
  if (tree === null || typeof tree !== 'object') return out
  if (Array.isArray(tree)) {
    for (const item of tree) containerIds(item, out)
    return out
  }
  /** Node-shaped view of the value. */
  const node = tree as {
    readonly id?: unknown
    readonly children?: readonly unknown[]
    readonly slots?: Readonly<Record<string, unknown>>
    readonly template?: unknown
  }
  /** True when the node owns other nodes. */
  const owns =
    (node.children?.length ?? 0) > 0 ||
    Object.keys(node.slots ?? {}).length > 0 ||
    node.template !== undefined
  if (typeof node.id === 'string' && owns) out.add(node.id)
  for (const value of Object.values(node)) containerIds(value, out)
  return out
}

/** Runs a one-shot `part-service` CLI subcommand; returns trimmed stdout. */
function catalogCli(args: readonly string[]): string {
  /** CLI run. */
  const run = Bun.spawnSync(['bun', CATALOG_MAIN, ...args], { cwd: REPO_ROOT })
  expect(run.exitCode, run.stderr.toString()).toBe(0)
  return run.stdout.toString().trim()
}

/** Starts `part-service serve --dev`; resolves with its URL once it prints it. */
function startCatalog(dataDir: string, editorOrigin: string): Promise<string> {
  /** Catalog process. */
  const proc: ChildProcess = spawn(
    'bun',
    [
      CATALOG_MAIN,
      'serve',
      '--dev',
      '--data',
      dataDir,
      '--port',
      '0',
      '--app-origin',
      `console=${CONSOLE_ORIGIN}`,
      '--app-origin',
      `editor=${editorOrigin}`,
      '--allow-origin',
      CONSOLE_ORIGIN,
      '--allow-origin',
      editorOrigin
    ],
    { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  cleanups.push(() => {
    proc.kill('SIGTERM')
  })
  return new Promise((ready, fail) => {
    /** Stdout seen so far. */
    let buffered = ''
    /** Stderr seen so far, for the exit message. */
    let errors = ''
    proc.stderr?.on('data', (chunk: Buffer) => {
      errors += chunk.toString('utf8')
    })
    proc.stdout?.on('data', (chunk: Buffer) => {
      buffered += chunk.toString('utf8')
      /** First printed URL, when a full JSON line has arrived. */
      const url = /\{"url":"(http:\/\/[^"]+)"/.exec(buffered)?.[1]
      if (url !== undefined) ready(url)
    })
    proc.on('exit', (code) => fail(new Error(`part-service exited (${String(code)}): ${errors}`)))
  })
}

/** Posts catalog command `path`; returns status, JSON body and headers. */
async function command(
  url: string,
  headers: Record<string, string>,
  input: Record<string, unknown>
): Promise<{ readonly status: number; readonly body: any; readonly headers: Headers }> {
  /** HTTP response. */
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ input })
  })
  return { status: res.status, body: await res.json().catch(() => ({})), headers: res.headers }
}

/** Creates a user with workspace `shop` and admin project `shop-admin`; returns a launch ticket. */
async function launchTicket(serviceUrl: string, consoleClient: string) {
  /** Headers of the console app client, which signs users up and launches the editor. */
  const base = { origin: CONSOLE_ORIGIN, 'ts-app-client': consoleClient }
  /** Signup result carrying the session. */
  const signup = await command(`${serviceUrl}/cmd/auth.signup`, base, {
    email: 'scan@example.com',
    displayName: 'Scan',
    password: 'password-123456'
  })
  expect(signup.status).toBe(200)
  /** Headers of the signed-in user. */
  const authed = { ...base, 'ts-authorization': `Session ${signup.headers.get('ts-session-set')}` }
  /** Tenants of the user. */
  const tenants = ((await command(`${serviceUrl}/cmd/auth.me`, authed, {})).body.output?.tenants ??
    []) as readonly { readonly id: string; readonly name?: string; readonly role?: string }[]
  /** The user's own tenant. */
  const tenant = tenants.find((t) => t.name !== 'Demo' && t.role !== 'member') ?? tenants[0]
  expect(tenant?.id, JSON.stringify(tenants)).toBeTypeOf('string')
  /** Tenant command root. */
  const root = `${serviceUrl}/t/${tenant?.id}`
  /** Workspace creation result. */
  const workspace = await command(`${root}/cmd/org.createWorkspace`, authed, {
    idempotencyKey: 'scan-workspace-shop',
    id: 'shop',
    title: 'Shop'
  })
  expect(workspace.status, JSON.stringify(workspace.body)).toBe(200)
  /** Project creation result. */
  const project = await command(`${root}/w/shop/cmd/org.createProject`, authed, {
    idempotencyKey: 'scan-project-shop-admin',
    id: 'shop-admin',
    title: 'Shop Admin',
    preset: 'admin'
  })
  expect(project.status, JSON.stringify(project.body)).toBe(200)
  /** Launch result with the one-time ticket. */
  const launch = await command(`${root}/w/shop/cmd/editor.launch`, authed, {
    project: 'shop-admin'
  })
  expect(launch.status).toBe(200)
  return (launch.body.output?.ticket ??
    new URLSearchParams(new URL(launch.body.output.url).hash.slice(1)).get('ticket')) as string
}

describe('A11 dev editor control scan', () => {
  it('owns every control by a leaf node address', async () => {
    /** Catalog data folder. */
    const dataDir = realpathSync(mkdtempSync(join(tmpdir(), 'part-editor-scan-')))
    cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }))
    /** Free port for the editor. */
    const probe = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() })
    /** Editor origin. */
    const editorOrigin = `http://127.0.0.1:${String(probe.port)}`
    await probe.stop(true)
    /** App client id of the editor. */
    const client = catalogCli(['app-client', 'create', '--data', dataDir, '--app', 'editor'])
    /** App client id of the console. */
    const consoleClient = catalogCli([
      'app-client',
      'create',
      '--data',
      dataDir,
      '--app',
      'console'
    ])
    /** Catalog URL. */
    const serviceUrl = await startCatalog(dataDir, editorOrigin)
    /** Editor in dev mode. */
    const editor = new EditorServer({
      service: serviceUrl,
      editorOrigin,
      appClient: client,
      dev: true
    })
    await editor.start(Number(new URL(editorOrigin).port))
    cleanups.push(() => editor.stop())
    /** Ticket opening the new project. */
    const ticket = await launchTicket(serviceUrl, consoleClient)

    browser = await chromium.launch({ headless: true })
    /** Editor tab. */
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await page.goto(`${editorOrigin}/launch?lang=en#ticket=${encodeURIComponent(ticket)}`)
    await page.locator('[data-outline-node]').first().waitFor({ state: 'visible', timeout: 60_000 })

    /** Editor nodes that own other nodes. */
    const containers = containerIds(JSON.parse(readComposed(EDITOR_PAGE)).root, new Set())
    /** Each control as `<tag>#<test id>` with the address of its nearest addressed element. */
    const owners = await page.$$eval(CONTROLS, (elements) =>
      elements.map((element) => ({
        control: `${element.tagName.toLowerCase()}#${element.getAttribute('data-testid') ?? ''}`,
        address: element.closest('[data-address]')?.getAttribute('data-address') ?? ''
      }))
    )
    expect(owners.length).toBeGreaterThan(0)
    expect(owners.filter((owner) => owner.address === '').map((owner) => owner.control)).toEqual([])
    expect(
      owners
        .filter((owner) => containers.has(owner.address.slice(owner.address.indexOf('/') + 1)))
        .map((owner) => `${owner.control} -> ${owner.address}`)
    ).toEqual([])
  }, 240_000)
})
