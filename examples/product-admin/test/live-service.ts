/**
 * Shared setup of the live browser suites of `examples/product-admin`: a production build of a
 * project copy pointed at a test part-service, a static server for it, and a dev part-service that
 * can be stopped and restarted on the same port.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { cpSync, existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { createRequire } from 'node:module'
import { extname, join, resolve } from 'node:path'
import { buildProdStaticApp } from '@migaia/part-host'

/** Canonical `examples/product-admin` directory. */
const PRODUCT_ADMIN_DIR = resolve(import.meta.dirname, '..')
/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')
/** Entry of the part-service command line. */
const SERVICE_MAIN = join(REPO_ROOT, 'apps/part-service/src/main.ts')
/** Root require for loading Playwright without extra package deps. */
export const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))
/** Address of the back office API the project names; the copy points it at the test service. */
const DEFAULT_ADMIN_API = 'http://127.0.0.1:4100/demo/admin'
/** Project files that name the back office address. */
const ADDRESS_FILES = ['helpers/admin-api.ts', 'pages/products.json']
/** Project folders the copy leaves out. */
const SKIPPED_DIRS = new Set(['node_modules', 'test', '.generated', 'dist'])

/** MIME types of the built files. */
const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8'
}

/** A free loopback port. */
export async function freePort(): Promise<number> {
  /** Probe server. */
  const probe = createNetServer()
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done))
  /** Port the system gave. */
  const port = (probe.address() as { port: number }).port
  await new Promise<void>((done) => probe.close(() => done()))
  return port
}

/** Serves `distDir`; unknown paths get `index.html` so client routes load. */
export async function startStaticServer(
  distDir: string
): Promise<{ server: Server; origin: string }> {
  /** Static server. */
  const server = createServer((req, res) => {
    /** Requested file. */
    const path = join(distDir, (req.url ?? '/').split('?')[0]?.replace(/^\/+/, '') ?? '')
    /** File to send. */
    const file = existsSync(path) && extname(path) !== '' ? path : join(distDir, 'index.html')
    res.writeHead(200, { 'content-type': MIME_BY_EXT[extname(file)] ?? 'application/octet-stream' })
    res.end(readFileSync(file))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return { server, origin: `http://127.0.0.1:${(server.address() as { port: number }).port}` }
}

/** Starts a dev part-service on `port` over `data`, trusting `origin`; resolves once it serves. */
export async function startService(
  port: number,
  data: string,
  origin: string
): Promise<ChildProcess> {
  /** Service process. */
  const child = spawn(
    'bun',
    [
      SERVICE_MAIN,
      'serve',
      '--dev',
      '--seed-demo',
      '--data',
      data,
      '--port',
      String(port),
      '--app-origin',
      'console=http://localhost:5176',
      '--allow-origin',
      origin
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  )
  await new Promise<void>((done, fail) => {
    child.stdout?.once('data', () => done())
    child.once('exit', (code) => fail(new Error(`part-service exited ${code}`)))
  })
  return child
}

/** Stops `child` with SIGTERM and waits for it to exit. */
export async function stopService(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return
  /** Exit of the process. */
  const exited = new Promise((done) => child.once('exit', done))
  child.kill('SIGTERM')
  await exited
}

/** Copy of product-admin whose back office address is `api`, built for production into `dist`. */
export async function buildApp(root: string, api: string): Promise<string> {
  /** Project copy, beside a link to the shared ui-lib its config names as `../ui-lib`. */
  const project = join(root, 'product-admin')
  symlinkSync(resolve(PRODUCT_ADMIN_DIR, '../ui-lib'), join(root, 'ui-lib'))
  cpSync(PRODUCT_ADMIN_DIR, project, {
    recursive: true,
    filter: (source) =>
      !SKIPPED_DIRS.has(source.slice(PRODUCT_ADMIN_DIR.length + 1).split('/')[0] ?? '')
  })
  symlinkSync(join(PRODUCT_ADMIN_DIR, 'node_modules'), join(project, 'node_modules'))
  for (const rel of ADDRESS_FILES) {
    /** File naming the address. */
    const file = join(project, rel)
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll(DEFAULT_ADMIN_API, api))
  }
  /** Build output. */
  const dist = join(root, 'dist')
  await buildProdStaticApp({ projectDir: project, outDir: dist })
  return dist
}
