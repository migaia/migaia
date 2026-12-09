#!/usr/bin/env bun
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { SessionApp } from '@migaia/part-contract/commands'
import { seedDemoCatalog } from '@migaia/partom-cli'
import { CatalogFailure } from './failure.ts'
import { isOpsNotesRequest, type IOpsNoteSocket } from './demo-admin/notes.ts'
import { createAppClient } from './identity/app-clients.ts'
import { IdentityTime, isAppOrigin, parseDuration } from './identity/config.ts'
import type { IIdentityConfig } from './identity/config.ts'
import { CatalogService } from './service.ts'
import { CatalogStore } from './store.ts'
import { CatalogText, IdentityText } from './text.ts'

/** Parsed command line: positional words and repeatable `--flag value` pairs. */
type IArgs = {
  readonly positional: readonly string[]
  readonly flags: ReadonlyMap<string, readonly string[]>
}

/** Flags that take no value. */
const BOOLEAN_FLAGS: ReadonlySet<string> = new Set(['--dev', '--seed-demo', '--no-seed-demo'])

/** Parses argv; boolean flags take no value and other flags take one value and may repeat. */
function parseArgs(argv: readonly string[]): IArgs {
  /** Positional words. */
  const positional: string[] = []
  /** Flag values. */
  const flags = new Map<string, string[]>()
  for (let index = 0; index < argv.length; index += 1) {
    /** Current token. */
    const token = argv[index] as string
    if (!token.startsWith('--')) {
      positional.push(token)
      continue
    }
    if (BOOLEAN_FLAGS.has(token)) {
      flags.set(token, ['true'])
      continue
    }
    flags.set(token, [...(flags.get(token) ?? []), argv[index + 1] ?? ''])
    index += 1
  }
  return { positional, flags }
}

/** First value of a flag. */
function flag(args: IArgs, name: string): string | undefined {
  return args.flags.get(name)?.[0]
}

/** Opens the store of `--data`. */
async function openStore(args: IArgs): Promise<CatalogStore> {
  /** Data directory. */
  const data = resolve(flag(args, '--data') ?? '.')
  mkdirSync(data, { recursive: true })
  return CatalogStore.open(join(data, 'catalog.sqlite'))
}

/** Identity settings of `serve`, or undefined when a flag is missing or invalid. */
function identityConfig(args: IArgs): Omit<IIdentityConfig, 'mailer'> | undefined {
  /** Origins by app. */
  const origins: Record<string, string> = {}
  for (const value of args.flags.get('--app-origin') ?? []) {
    /** `app=origin`. */
    const at = value.indexOf('=')
    /** App name. */
    const app = value.slice(0, at)
    /** Origin. */
    const origin = value.slice(at + 1)
    if (at < 0 || !(app in SessionApp) || !isAppOrigin(origin)) return undefined
    origins[app] = origin
  }
  if (origins.console === undefined) return undefined
  /** Invite lifetime. */
  const inviteTtlMs = parseDuration(flag(args, '--invite-ttl') ?? '7d', IdentityTime.maxInviteTtlMs)
  /** Reset lifetime. */
  const resetTtlMs = parseDuration(flag(args, '--reset-ttl') ?? '30m', IdentityTime.maxResetTtlMs)
  if (inviteTtlMs === undefined || resetTtlMs === undefined) return undefined
  return {
    origins: {
      console: origins.console,
      ...(origins.editor === undefined ? {} : { editor: origins.editor })
    },
    inviteTtlMs,
    resetTtlMs,
    dev: args.flags.has('--dev'),
    clock: Date.now
  }
}

/**
 * Remote build directories of `serve`: each `--project-dir <t>/<w>/<p>=<dir>` registers one
 * project; a value without `=` is the default directory.
 */
function projectDirs(args: IArgs): { byProject: Map<string, string>; fallback?: string } {
  /** Registered directories. */
  const byProject = new Map<string, string>()
  /** Default directory. */
  let fallback: string | undefined
  for (const value of args.flags.get('--project-dir') ?? []) {
    /** Separator. */
    const at = value.indexOf('=')
    if (at < 0) fallback = resolve(value)
    else byProject.set(value.slice(0, at), resolve(value.slice(at + 1)))
  }
  return fallback === undefined ? { byProject } : { byProject, fallback }
}

/** Service log: one JSON line per event on standard error. */
function serviceLog(message: string, fields: Readonly<Record<string, unknown>>): void {
  console.error(JSON.stringify({ message, ...fields }))
}

/**
 * Routes one request: an ops notes request is refused or upgraded to a WebSocket (answering
 * nothing), an event stream is kept open past the idle limit, the rest go to the service.
 */
async function route(
  service: CatalogService,
  request: Request,
  bun: Bun.Server<undefined>
): Promise<Response | undefined> {
  if (isOpsNotesRequest(request)) {
    /** Refusal for the mode or origin. */
    const refusal = await service.server.refuseNotes(request)
    if (refusal !== undefined) return refusal
    if (bun.upgrade(request)) return undefined
  }
  return service.server.handle(request, bun.requestIP(request)?.address ?? '')
}

/** WebSocket handlers of the server: every socket is an ops notes socket of the Demo API. */
function notesSockets(service: CatalogService): Bun.WebSocketHandler<undefined> {
  return {
    open: (socket) => service.server.notes?.join(socket as IOpsNoteSocket),
    message: (socket, message) => service.server.notes?.receive(socket as IOpsNoteSocket, message),
    close: (socket) => service.server.notes?.leave(socket as IOpsNoteSocket)
  }
}

/** `serve`: starts the server on 127.0.0.1 and prints `{ url }`; stops on SIGINT/SIGTERM. */
async function serve(args: IArgs): Promise<number> {
  /** Identity settings. */
  const identity = identityConfig(args)
  if (identity === undefined) {
    console.error(CatalogText.usage)
    return 2
  }
  /** Store. */
  const store = await openStore(args)
  /** Remote build directories. */
  const dirs = projectDirs(args)
  /** Assembled service. */
  let service: CatalogService
  try {
    service = new CatalogService({
      store,
      identity,
      projectDir: dirs.fallback,
      projectDirs: dirs.byProject,
      ...(flag(args, '--public-base') === undefined
        ? {}
        : { publicBase: flag(args, '--public-base') as string }),
      allowOrigins: args.flags.get('--allow-origin') ?? [],
      log: serviceLog
    })
  } catch (error) {
    try {
      await store.close()
    } catch (closeError) {
      throw new AggregateError([error, closeError], CatalogText.requestInvalid)
    }
    throw error
  }
  service.start()
  /** HTTP server. */
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: Number(flag(args, '--port') ?? 0),
    // The catalog listens on loopback for the console and editor relays, which keep connections
    // alive. With an idle limit, a request that reaches a kept connection while a slow request
    // holds the event loop can find the connection closed by the idle sweep before it is read,
    // and the relay sees ECONNRESET. The relays bound their own pools, so no idle limit is needed.
    idleTimeout: 0,
    fetch: (request, bun) => route(service, request, bun),
    websocket: notesSockets(service)
  })
  const url = `http://127.0.0.1:${server.port}`
  if (identity.dev && !args.flags.has('--no-seed-demo')) {
    try {
      await seedDemoCatalog({ serviceUrl: url, origin: identity.origins.console })
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { readonly code: unknown }).code)
          : 'DEMO_SEED_FAILED'
      const message = error instanceof Error ? error.message : String(error)
      console.error(JSON.stringify({ error: { code, message } }))
      await server.stop(true)
      await service.close()
      await store.close()
      return 1
    }
  }
  console.log(JSON.stringify({ url }))
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => void stop(server, service, store))
  return 0
}

/** `app-client create`: prints a new app client credential once. */
async function appClientCreate(args: IArgs): Promise<number> {
  /** App. */
  const app = flag(args, '--app')
  if (app !== SessionApp.console && app !== SessionApp.editor) {
    console.error(CatalogText.usage)
    return 2
  }
  /** Store. */
  const store = await openStore(args)
  try {
    console.log(await store.transaction((tx) => createAppClient(tx, app, new Date().toISOString())))
  } finally {
    await store.close()
  }
  return 0
}

/** `bootstrap`: the first user (password from standard input) through the command engine. */
async function bootstrap(args: IArgs): Promise<number> {
  /** Password from standard input. */
  const password = (await new Response(Bun.stdin.stream()).text()).replace(/\r?\n$/, '')
  /** Email and name. */
  const email = flag(args, '--email')
  /** Display name. */
  const name = flag(args, '--name')
  if (email === undefined || name === undefined || password === '') {
    console.error(IdentityText.passwordMissing)
    return 2
  }
  /** Store. */
  const store = await openStore(args)
  try {
    /** Service (development off; no mail needed). */
    const service = new CatalogService({
      store,
      identity: {
        origins: { console: 'http://localhost' },
        inviteTtlMs: IdentityTime.defaultInviteTtlMs,
        resetTtlMs: IdentityTime.defaultResetTtlMs,
        dev: false,
        clock: Date.now
      },
      projectDir: undefined,
      allowOrigins: [],
      log: () => undefined
    })
    /** Tenant name. */
    const tenantName = flag(args, '--tenant-name')
    /** Output. */
    const output = (await service.engine.runInProcess(
      'org.bootstrap',
      {
        owner: { email, displayName: name, password },
        ...(tenantName === undefined ? {} : { tenant: { name: tenantName } })
      },
      { sort: 'user', id: 'bootstrap', actor: 'bootstrap', address: '', device: '', origin: null }
    )) as { user: { id: string }; tenant: { id: string } }
    console.log(JSON.stringify({ user: output.user.id, tenant: output.tenant.id }))
    await service.close()
    return 0
  } catch (error) {
    if (!(error instanceof CatalogFailure)) throw error
    console.error(JSON.stringify({ error: { code: error.code, message: error.message } }))
    return 1
  } finally {
    await store.close()
  }
}

/** Stops accepting requests, waits for running ones, then closes audit and storage. */
async function stop(
  server: ReturnType<typeof Bun.serve>,
  service: CatalogService,
  store: CatalogStore
): Promise<void> {
  service.server.close()
  await server.stop(false)
  await service.close()
  await store.close()
  process.exit(0)
}

/** Dispatches a command. */
async function main(argv: readonly string[]): Promise<number> {
  /** Parsed arguments. */
  const args = parseArgs(argv)
  /** Command words. */
  const [first, second] = args.positional
  if (first === 'serve') return serve(args)
  if (first === 'app-client' && second === 'create') return appClientCreate(args)
  if (first === 'bootstrap') return bootstrap(args)
  console.error(CatalogText.usage)
  return 2
}

if (import.meta.main) {
  /** Exit code of a one-shot command; `serve` keeps running. */
  const code = await main(process.argv.slice(2))
  if (code !== 0 || process.argv[2] !== 'serve') process.exit(code)
}
