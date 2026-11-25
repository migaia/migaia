/**
 * CLI command entrypoints for `partom pull`, `partom push`, `partom doctor`, `partom publish`,
 * `partom promote`, and `partom rollback` (`codegen-delivery.sdd.md` R2, R7).
 */
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { ExitCode, flag, type IArgs } from '../args.ts'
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

/** Minimal HTTP transport talking to `apps/part-catalog` delivery endpoints. */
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
      ...(this.#token ? { authorization: `Bearer ${this.#token}` } : {}),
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
    if (!res.ok) throw new Error(`GET /tree failed: ${res.status}`)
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
    if (!res.ok) throw new Error(`GET blob ${hash} failed: ${res.status}`)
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
    if (!res.ok) throw new Error(`PUT /tree failed: ${res.status}`)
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
    if (!res.ok) throw new Error(`PUT env ${env} failed: ${res.status}`)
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
    if (!res.ok) throw new Error(`promote ${fromEnv} -> ${toEnv} failed: ${res.status}`)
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
    if (!res.ok) throw new Error(`rollback ${env} failed: ${res.status}`)
    return (await res.json()) as { buildId: string; artifactHash: string }
  }
}

/** Resolves the catalog HTTP transport from `--service` / `PARTOM_SERVICE` and `PARTOM_TOKEN`. */
function transportFromArgs(args: IArgs): HttpSyncTransport {
  /** Base URL. */
  const service = flag(args, '--service') ?? process.env.PARTOM_SERVICE ?? 'http://127.0.0.1:5173'
  return new HttpSyncTransport(service, process.env.PARTOM_TOKEN)
}

/** Runs `partom doctor` (capability graph problems + AST contract checks). */
export async function doctorCommand(args: IArgs): Promise<number> {
  /** Located project root. */
  const { root } = findProjectDir(flag(args, '--project') ?? process.cwd())
  /** Unified PartHost. */
  const host = await createPartHost({ plugins: [domPlugin(), reactPlugin()] })
  try {
    /** Scanned project & graph. */
    const project = host.scan(root)
    const graph = host.graph(project)
    /** Combined findings. */
    const findings = [
      ...graph.problems.map((message) => ({ level: 'error' as const, path: root, message })),
      ...host.check(project, graph)
    ]
    /** Blocking error count. */
    const errorCount = findings.filter((f) => f.level === 'error').length
    console.log(JSON.stringify({ ok: errorCount === 0, root, findings }, null, 2))
    return errorCount === 0 ? ExitCode.ok : ExitCode.problems
  } finally {
    await host.dispose()
  }
}

/** Runs `partom pull [--upstream] [--update-libs]`. */
export async function pullCommand(args: IArgs): Promise<number> {
  /** Pull result. */
  const result = await syncPull({
    cwd: flag(args, '--project') ?? process.cwd(),
    transport: transportFromArgs(args),
    upstream: args.flags.has('--upstream'),
    updateLibs: args.flags.has('--update-libs')
  })
  console.log(JSON.stringify(result, null, 2))
  return result.conflicts.length === 0 ? ExitCode.ok : ExitCode.problems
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
