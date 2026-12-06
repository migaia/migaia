/**
 * CLI command entrypoints for `partom pull`, `partom push`, `partom doctor`, `partom publish`,
 * `partom promote`, and `partom rollback`.
 */
import { TsHeader } from '@migaia/part-contract'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'
import { ExitCode, flag, type IArgs } from '../args.ts'
import { LocalLinkSyncController } from './dev-link.ts'
import {
  findProjectDir,
  syncPromote,
  syncPublish,
  syncPull,
  syncPush,
  syncRollback,
  type IProjectManifest,
  type ISyncTransport
} from './index.ts'
import { PartCliErrorCode } from '../error-code.ts'
import { createPartCliError, PartCliText } from '../errors.ts'

/** Minimal HTTP transport talking to `apps/part-service` delivery endpoints. */
class HttpSyncTransport implements ISyncTransport {
  /** Base catalog service URL. */
  readonly #baseUrl: string
  /** Optional bearer token from environment (`PARTOM_TOKEN`). */
  readonly #token: string | undefined

  /** Captures catalog base URL and optional token. */
  constructor(baseUrl: string, token?: string) {
    this.#baseUrl = baseUrl.replace(/\/$/, '')
    this.#token = token
  }

  /** Builds request headers with optional bearer token. */
  #headers(extra: Readonly<Record<string, string>> = {}): Record<string, string> {
    return {
      ...(this.#token ? { [TsHeader.authorization]: `Bearer ${this.#token}` } : {}),
      ...extra
    }
  }

  /** Resolves the project URL prefix (`/t/:org/w/:workspace/p/:project`). */
  #projectBase(project: IProjectManifest, upstream?: boolean): string {
    /** Active project coordinates (upstream or current). */
    const org = upstream ? (project.upstream?.org ?? project.org) : project.org
    const workspace = upstream
      ? (project.upstream?.workspace ?? project.workspace ?? 'default')
      : (project.workspace ?? 'default')
    const id = upstream ? (project.upstream?.project ?? project.project) : project.project
    return `${this.#baseUrl}/t/${encodeURIComponent(org)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(id)}`
  }

  async getTree(project: IProjectManifest, since?: number, upstream?: boolean) {
    /** Query string for incremental pull. */
    const qs = since !== undefined ? `?since=${since}` : ''
    /** HTTP response. */
    const res = await fetch(`${this.#projectBase(project, upstream)}/tree${qs}`, {
      headers: this.#headers()
    })
    if (!res.ok)
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed('GET /tree', res.status)
      )
    return (await res.json()) as {
      rev: number
      files: { path: string; hash: string; size: number }[]
      deleted: string[]
    }
  }

  async getBlob(project: IProjectManifest, hash: string, upstream?: boolean): Promise<Uint8Array> {
    /** HTTP response. */
    const res = await fetch(
      `${this.#projectBase(project, upstream)}/tree/blobs/${encodeURIComponent(hash)}`,
      { headers: this.#headers() }
    )
    if (!res.ok)
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed(`GET blob ${hash}`, res.status)
      )
    return new Uint8Array(await res.arrayBuffer())
  }

  async putTree(
    project: IProjectManifest,
    input: {
      readonly base: number
      readonly changes: readonly {
        readonly path: string
        readonly hash: string
        readonly bytes: Uint8Array
      }[]
      readonly deletes: readonly string[]
    }
  ) {
    /** HTTP response. */
    const res = await fetch(`${this.#projectBase(project)}/tree`, {
      method: 'PUT',
      headers: this.#headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({
        base: input.base,
        changes: input.changes.map((c) => ({
          path: c.path,
          hash: c.hash,
          bytesBase64: Buffer.from(c.bytes).toString('base64')
        })),
        deletes: input.deletes
      })
    })
    if (res.status === 409) {
      /** Conflict payload from catalog. */
      const body = (await res.json()) as { currentRev?: number; conflicts?: string[] }
      return {
        ok: false as const,
        code: 'PROJECT_REVISION_CONFLICT' as const,
        currentRev: body.currentRev ?? 0,
        conflicts: body.conflicts ?? []
      }
    }
    if (!res.ok)
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed('PUT /tree', res.status)
      )
    /** Committed push payload. */
    const committed = (await res.json()) as { rev: number; changed: string[]; deleted: string[] }
    return { ok: true as const, ...committed }
  }

  async publishEnv(project: IProjectManifest, env: string, rev: number) {
    /** HTTP response. */
    const res = await fetch(`${this.#projectBase(project)}/env/${encodeURIComponent(env)}`, {
      method: 'PUT',
      headers: this.#headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({ rev })
    })
    if (!res.ok)
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed(`PUT env ${env}`, res.status)
      )
    return (await res.json()) as { buildId: string; artifactHash: string }
  }

  async promoteEnv(project: IProjectManifest, fromEnv: string, toEnv: string) {
    /** HTTP response. */
    const res = await fetch(
      `${this.#projectBase(project)}/env/${encodeURIComponent(toEnv)}/promote`,
      {
        method: 'POST',
        headers: this.#headers({ 'content-type': 'application/json' }),
        body: JSON.stringify({ from: fromEnv })
      }
    )
    if (!res.ok)
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed(`promote ${fromEnv} -> ${toEnv}`, res.status)
      )
    return (await res.json()) as { buildId: string; artifactHash: string }
  }

  async rollbackEnv(project: IProjectManifest, env: string) {
    /** HTTP response. */
    const res = await fetch(
      `${this.#projectBase(project)}/env/${encodeURIComponent(env)}/rollback`,
      {
        method: 'POST',
        headers: this.#headers()
      }
    )
    if (!res.ok)
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed(`rollback ${env}`, res.status)
      )
    return (await res.json()) as { buildId: string; artifactHash: string }
  }
}

/** Resolves the catalog HTTP transport from `--service` / `PARTOM_SERVICE` and `PARTOM_TOKEN`. */
export function transportFromArgs(args: IArgs): HttpSyncTransport {
  /** Base URL. */
  const service = flag(args, '--service') ?? process.env.PARTOM_SERVICE ?? 'http://127.0.0.1:5173'
  return new HttpSyncTransport(service, process.env.PARTOM_TOKEN)
}

/** Runs `partom doctor` (capability graph problems + AST contract checks). */
export async function doctorCommand(args: IArgs): Promise<number> {
  /** Located project root. */
  const { root } = findProjectDir(flag(args, '--project') ?? process.cwd())
  /** Scanned project and relationship graph. */
  const project = await scanProject(root)
  const graph = buildGraph(project)
  /** Combined findings. */
  const findings = [
    ...graph.problems.map((message) => ({ level: 'error' as const, path: root, message })),
    ...checkProject(project)
  ]
  /** Blocking error count. */
  const errorCount = findings.filter((f) => f.level === 'error').length
  console.log(JSON.stringify({ ok: errorCount === 0, root, findings }, null, 2))
  return errorCount === 0 ? ExitCode.ok : ExitCode.problems
}

/** Runs `partom pull [--upstream] [--update-libs] [--watch]`. */
export async function pullCommand(args: IArgs): Promise<number> {
  const cwd = flag(args, '--project') ?? process.cwd()
  const transport = transportFromArgs(args)
  /** Initial pull result. */
  const result = await syncPull({
    cwd,
    transport,
    upstream: args.flags.has('--upstream'),
    updateLibs: args.flags.has('--update-libs')
  })
  console.log(JSON.stringify(result, null, 2))
  if (result.conflicts.length > 0) return ExitCode.problems
  if (args.flags.has('--watch')) {
    /** Non-destructive pull-watch controller that stops immediately on any cloud/local conflict. */
    const controller = new LocalLinkSyncController({
      cwd,
      transport,
      onConflictStop: (report) => {
        console.error(JSON.stringify(report))
      }
    })
    controller.startPullWatch()
    await new Promise<void>((resolveStop) => {
      process.once('SIGINT', () => {
        void controller.stop().finally(resolveStop)
      })
      process.once('SIGTERM', () => {
        void controller.stop().finally(resolveStop)
      })
    })
  }
  return ExitCode.ok
}

/** Runs `partom push [--dry-run] [paths...]`. */
export async function pushCommand(args: IArgs): Promise<number> {
  /** Optional explicit file paths. */
  const paths = args.positional.slice(1)
  /** Push result. */
  const result = await syncPush({
    cwd: flag(args, '--project') ?? process.cwd(),
    transport: transportFromArgs(args),
    dryRun: args.flags.has('--dry-run'),
    ...(paths.length > 0 ? { paths } : {})
  })
  console.log(JSON.stringify(result, null, 2))
  return result.ok ? ExitCode.ok : ExitCode.problems
}

/** Runs `partom publish <env>`. */
export async function publishCommand(args: IArgs): Promise<number> {
  /** Target environment (default `dev`). */
  const env = args.positional[1] ?? 'dev'
  const out = await syncPublish(
    flag(args, '--project') ?? process.cwd(),
    env,
    transportFromArgs(args)
  )
  console.log(JSON.stringify(out, null, 2))
  return ExitCode.ok
}

/** Runs `partom promote <from> <to>`. */
export async function promoteCommand(args: IArgs): Promise<number> {
  const fromEnv = args.positional[1] ?? 'dev'
  const toEnv = args.positional[2] ?? 'staging'
  const out = await syncPromote(
    flag(args, '--project') ?? process.cwd(),
    fromEnv,
    toEnv,
    transportFromArgs(args)
  )
  console.log(JSON.stringify(out, null, 2))
  return ExitCode.ok
}

/** Runs `partom rollback <env>`. */
export async function rollbackCommand(args: IArgs): Promise<number> {
  const env = args.positional[1] ?? 'dev'
  const out = await syncRollback(
    flag(args, '--project') ?? process.cwd(),
    env,
    transportFromArgs(args)
  )
  console.log(JSON.stringify(out, null, 2))
  return ExitCode.ok
}
