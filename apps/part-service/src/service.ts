import { DemoAdminApi } from './demo-admin/api.ts'
import type { ICommandDefinition } from '@migaia/part-contract/commands'
import { Commands } from '@migaia/part-contract/commands'
import { AuditTrail } from './audit.ts'
import { CommandExits } from './command-http.ts'
import { AccountCommands } from './commands/auth.ts'
import type { ICommandHandlers } from './commands/context.ts'
import { DevCommands } from './commands/dev.ts'
import { EditorCommands } from './commands/editor.ts'
import { CommandEngine } from './commands/engine.ts'
import { AuditCommands, CommandLister, MiscHandlers } from './commands/misc.ts'
import { OrgCommands } from './commands/org.ts'
import { ProjectCommands, WRITABLE_EXEMPT } from './commands/project.ts'
import { DraftCommands } from './commands/draft.ts'
import { ReleaseCommands } from './commands/release.ts'
import { ProjectBytes } from './byte-routes.ts'
import { PurgeRunner } from './purge-runner.ts'
import { CatalogPlugins } from './catalog-plugins.ts'
import type { ICatalogCore } from './project-core.ts'
import { PrincipalResolver } from './auth.ts'
import { IdentityTime, type IIdentityConfig } from './identity/config.ts'
import { ExpirySweeper } from './identity/expiry.ts'
import { LocalOutbox } from './identity/mailer.ts'
import { IdentityServices, type IIdentityLog } from './identity/services.ts'
import type { IProjectFacts } from './identity/types.ts'
import { ProjectIndexFacts } from './project-facts.ts'
import manifest from '../package.json' with { type: 'json' }
import { buildOpenApi, type IOpenApiCommand, type IOpenApiExit } from './openapi.ts'
import { CatalogServer } from './server.ts'
import type { CatalogStore } from './store.ts'
import { IdentityText } from './text.ts'
import { REMOVAL, Time } from './service-rules.ts'

/** A handler table without the given names (the caller's tables replace them). */
function withoutNames(table: ICommandHandlers, names: ReadonlySet<string>): ICommandHandlers {
  /** Kept handlers. */
  const kept: Record<string, ICommandHandlers[string]> = {}
  for (const [name, handler] of Object.entries(table)) if (!names.has(name)) kept[name] = handler
  return kept
}

/** Exits a command can be listed on, in the order the OpenAPI document names them. */
const OPENAPI_EXITS: readonly IOpenApiExit[] = ['service', 'tenant', 'workspace']

/** Options of one assembled service. */
export type ICatalogServiceOptions = {
  readonly store: CatalogStore
  readonly identity: Omit<IIdentityConfig, 'mailer'>
  /** Default project build directory. */
  readonly projectDir: string | undefined
  /** Project build directories by `<tenant>/<workspace>/<project>`. */
  readonly projectDirs?: ReadonlyMap<string, string>
  /** Public base address of published assets (defaults to `http://127.0.0.1`). */
  readonly publicBase?: string
  readonly allowOrigins: readonly string[]
  readonly log: IIdentityLog
  /** Project facts port; defaults to catalog-org's project index. */
  readonly facts?: IProjectFacts
  /** Extra handler tables; their names replace the catalog's own handlers of the same name. */
  readonly handlers?: readonly ICommandHandlers[]
  /** Definitions to pair with; defaults to the contract command table. */
  readonly definitions?: Readonly<Record<string, ICommandDefinition>>
  /** Deadline of every command in milliseconds, replacing the per-command defaults (tests). */
  readonly deadlineMs?: number
  /** Mailer override; defaults to the local outbox in development and none otherwise. */
  readonly mailer?: IIdentityConfig['mailer']
}

/**
 * The assembled catalog service: audit trail, identity services, handler tables, command engine
 * (handler pairing happens here and fails startup on mistakes), lister, principal resolver, exits,
 * HTTP server and the expiry sweeper. `close` stops the sweeper first.
 */
export class CatalogService {
  /** HTTP request handler. */
  readonly server: CatalogServer
  /** Command engine. */
  readonly engine: CommandEngine
  /** Identity services. */
  readonly identity: IdentityServices
  /** Audit trail. */
  readonly audit: AuditTrail
  /** Expiry sweeper. */
  readonly sweeper: ExpirySweeper
  /** Scheduled project and workspace purge. */
  readonly purge: PurgeRunner
  /** Command exits; the OpenAPI document lists their attached routes. */
  readonly #exits: CommandExits
  /** Whether the service runs in dev mode and so answers the Demo back office API. */
  readonly #dev: boolean
  /** The OpenAPI document as JSON text, built on its first read. */
  #openapi: string | undefined

  /** Assembles every part; throws (nothing to undo besides the caller's store) on pairing errors. */
  constructor(options: ICatalogServiceOptions) {
    this.audit = new AuditTrail()
    /** Project facts port. */
    const facts = options.facts ?? new ProjectIndexFacts()
    /** Mailer. */
    const mailer =
      options.mailer ??
      (options.identity.dev ? new LocalOutbox(options.store, options.identity.clock) : undefined)
    if (mailer === undefined) options.log(IdentityText.mailerMissing, {})
    this.identity = new IdentityServices({
      config: { ...options.identity, mailer },
      store: options.store,
      audit: this.audit,
      log: options.log,
      facts
    })
    /** Organisation handlers. */
    const org = new OrgCommands(this.identity)
    /** Account handlers. */
    const account = new AccountCommands(this.identity, org)
    /** Listing handler. */
    const misc = new MiscHandlers()
    /** Shared collaborators of the catalog tables. */
    const core: ICatalogCore = {
      identity: this.identity,
      audit: this.audit,
      dirs: {
        byProject: options.projectDirs ?? new Map(),
        ...(options.projectDir === undefined ? {} : { fallback: options.projectDir })
      },
      publicBase: options.publicBase ?? 'http://127.0.0.1',
      log: options.log
    }
    /** Lock table, usage index, materials and assets. */
    const plugins = new CatalogPlugins(core)
    /** Catalog tables. */
    const catalog: ICommandHandlers[] = [
      new ProjectCommands(core).table(),
      new DraftCommands(core).table(),
      new ReleaseCommands(core, (c, id) => plugins.materialHistory(c, id)).table(),
      new AuditCommands(this.audit).table(),
      ...plugins.tables()
    ]
    /** Names given by the caller's tables. */
    const replaced = new Set((options.handlers ?? []).flatMap((table) => Object.keys(table)))
    /** Registered tables. */
    const tables: ICommandHandlers[] = [
      ...(options.handlers ?? []),
      ...catalog.map((table) => withoutNames(table, replaced)),
      account.table(),
      org.table(),
      new EditorCommands(this.identity).table(),
      misc.table(),
      ...(options.identity.dev ? [new DevCommands().table()] : [])
    ]
    /** Definitions. */
    const definitions =
      options.definitions ?? (Commands as unknown as Readonly<Record<string, ICommandDefinition>>)
    this.engine = new CommandEngine({
      store: options.store,
      audit: this.audit,
      gate: this.identity.checker,
      handlers: tables,
      dev: options.identity.dev,
      clock: options.identity.clock,
      log: options.log,
      definitions,
      facts: facts,
      writableExempt: WRITABLE_EXEMPT,
      ...(options.deadlineMs === undefined ? {} : { deadlineMs: options.deadlineMs })
    })
    /** Lister. */
    const lister = new CommandLister(this.engine, this.identity.checker)
    misc.bind(lister)
    /** Command exits and byte routes. */
    const exits = new CommandExits({
      store: options.store,
      engine: this.engine,
      lister,
      gate: this.identity.checker,
      principals: new PrincipalResolver(
        options.store,
        this.identity.sessions,
        options.identity.clock
      ),
      bytes: {
        ...account.bytes(this.engine.limiter),
        ...new ProjectBytes({
          store: options.store,
          audit: this.audit,
          queue: this.engine.queue,
          limiter: this.engine.limiter,
          gate: this.identity.checker,
          clock: options.identity.clock,
          origins: options.identity.origins,
          log: options.log
        }).handlers(),
        ...plugins.bytes(options.store, this.engine, options.identity.clock)
      },
      clock: options.identity.clock
    })
    this.#exits = exits
    this.#dev = options.identity.dev
    this.server = new CatalogServer({
      allowOrigins: options.allowOrigins,
      openapi: () => this.openapi(),
      ...(options.identity.dev
        ? {
            demo: {
              api: new DemoAdminApi(),
              // The editor preview runs on an app origin, so the apps may read the sample data.
              origins: [...options.allowOrigins, ...Object.values(options.identity.origins)]
            }
          }
        : {}),
      exits
    })
    this.purge = new PurgeRunner({
      store: options.store,
      queue: this.engine.queue,
      audit: this.audit,
      clock: options.identity.clock,
      log: options.log
    })
    this.sweeper = new ExpirySweeper({
      store: options.store,
      clock: options.identity.clock,
      log: options.log,
      tables: [this.identity.signupByEmail, this.identity.signupBySource, this.engine.limiter]
    })
  }

  /**
   * The OpenAPI document of this service as JSON text: its commands with the exits that answer
   * them, its attached byte routes and, in dev mode, the Demo back office API.
   */
  openapi(): string {
    if (this.#openapi !== undefined) return this.#openapi
    /** Commands with their exits. */
    const commands: IOpenApiCommand[] = []
    for (const definition of this.engine.definitions()) {
      // Three fixed exits.
      commands.push({
        definition,
        exits: OPENAPI_EXITS.filter(
          (exit) => this.engine.definitionOn(definition.name, exit) !== undefined
        )
      })
    }
    this.#openapi = JSON.stringify(
      buildOpenApi({
        version: manifest.version,
        commands,
        routes: this.#exits.routes(),
        demo: this.#dev
      })
    )
    return this.#openapi
  }

  /** Starts the hourly expiry sweep. */
  start(): void {
    this.sweeper.start(IdentityTime.sweepMs)
    this.purge.start(REMOVAL.checkEvery * Time.minute)
  }

  /** Stops the sweep and the purge timer. */
  async close(): Promise<void> {
    await this.sweeper.stop()
    await this.purge.stop()
  }
}
