/**
 * `partom graph` and `partom codegen` commands powered by the unified `@migaia/part-host`
 * `PartHost` (`createPartHost({ plugins: [domPlugin(), reactPlugin({ ... })] })`).
 */
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createPartHost, type IPartGraphQuery } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { ExitCode, flag, type IArgs } from '../args.ts'

/** Resolves the target project root (`--project` or cwd, plus optional `--studio` subpath). */
function resolveTargetRoot(args: IArgs): string {
  /** Base project root. */
  const base = resolve(flag(args, '--project') ?? process.cwd())
  if (!args.flags.has('--studio')) return base
  /** Studio directory under `<org>/<project>/studio`. */
  const studio = join(base, 'studio')
  return existsSync(studio) ? studio : base
}

/** Converts CLI positional tokens into a typed `IPartGraphQuery`. */
function parseGraphQuery(what: string | undefined, qArgs: readonly string[]): IPartGraphQuery {
  switch (what) {
    case 'node':
      return { kind: 'node', pageId: qArgs[0] ?? '', nodeId: qArgs[1] ?? '' }
    case 'part':
      return { kind: 'part', partId: qArgs[0] ?? '' }
    case 'store':
      return { kind: 'store', storeId: qArgs[0] ?? '' }
    case 'context':
      return { kind: 'context', contextId: qArgs[0] ?? '' }
    case 'event':
      return {
        kind: 'event',
        pageId: qArgs[0] ?? '',
        nodeId: qArgs[1] ?? '',
        eventName: qArgs[2] ?? ''
      }
    case 'trace':
      return {
        kind: 'trace',
        pageId: qArgs[0] ?? '',
        nodeId: qArgs[1] ?? '',
        eventName: qArgs[2] ?? ''
      }
    case 'impact':
      return { kind: 'impact', unitKey: qArgs[0] ?? '' }
    default:
      return { kind: 'overview' }
  }
}

/** Runs `partom graph [overview|node|part|store|context|event|trace|impact] ...`. */
export async function graphCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Unified PartHost backed by `@migaia/plugin-host`. */
  const host = await createPartHost({ plugins: [domPlugin(), reactPlugin()] })
  try {
    /** Scanned project. */
    const project = host.scan(root)
    /** Built capability graph. */
    const graph = host.graph(project)
    const [, what, ...qArgs] = args.positional
    /** Computed Agent/developer query response. */
    const answer = host.query(graph, parseGraphQuery(what, qArgs))
    console.log(JSON.stringify(answer, null, 2))
    return ExitCode.ok
  } finally {
    await host.dispose()
  }
}

/** Runs `partom codegen [--out .generated] [--prod] [--check-only]` via PartHost. */
export async function codegenCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Output directory for generated React code. */
  const outDir = resolve(flag(args, '--out') ?? join(root, '.generated'))
  /** Production flag strips dev markers. */
  const prod = args.flags.has('--prod')
  /** Unified PartHost backed by `@migaia/plugin-host`. */
  const host = await createPartHost({
    plugins: [domPlugin(), reactPlugin({ devMarkers: !prod })]
  })
  try {
    /** Scanned project. */
    const project = host.scan(root)
    /** Capability graph. */
    const graph = host.graph(project)
    /** Contract check findings from built-in AST rules + plugin `check` pipeline. */
    const findings = host.check(project, graph)
    /** Total errors across graph and check stages. */
    const errors = [
      ...graph.problems.map((p) => ({ level: 'error' as const, path: root, message: p })),
      ...findings.filter((f) => f.level === 'error')
    ]
    if (errors.length > 0) {
      console.log(
        JSON.stringify(
          { ok: false, findings: [...errors, ...findings.filter((f) => f.level === 'warning')] },
          null,
          2
        )
      )
      return ExitCode.problems
    }
    if (args.flags.has('--check-only')) {
      console.log(JSON.stringify({ ok: true, warnings: findings.length }))
      return ExitCode.ok
    }
    /** Written output file paths from `host.codegen.generate`. */
    const written = host.codegen.generate(project, graph, { outDir, dev: !prod })
    console.log(JSON.stringify({ ok: true, outDir, written }))
    return ExitCode.ok
  } finally {
    await host.dispose()
  }
}
