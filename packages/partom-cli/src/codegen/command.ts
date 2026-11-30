/**
 * Tianshu CLI command implementations for `generate`/`codegen`, `check`, `graph`, `usage`, `edit`,
 * `extract`, `mcp`, `skill`, `init`, `preset`, and `types`.
 */
import { spawnSync } from 'node:child_process'
import { transportFromArgs } from '../sync/command.ts'
import { LocalLinkSyncController } from '../sync/dev-link.ts'
import { loadWorkspaceConfig } from '../sync/workspace-config.ts'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import {
  buildGraph,
  checkProject,
  executeEditCommand,
  generate,
  generatePageJsonSchema,
  generateProjectTypes,
  queryContext,
  queryEvent,
  queryImpact,
  queryNode,
  queryOverview,
  queryPart,
  queryResource,
  queryStore,
  queryTrace,
  scanProject,
  type IGraph
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import { ExitCode, flag, type IArgs } from '../args.ts'
import { PartCliErrorCode } from '../error-code.ts'
import { createPartCliError, PartCliText } from '../errors.ts'
import { extractPartToDir } from '../extract.ts'
import { runMcpStdioServer } from '../mcp.ts'
import { DEFAULT_PRESETS_DIR, loadPresetSpec } from '../presets/blocks.ts'
import { diffPresetAgainstDir } from '../presets/diff.ts'
import { initProjectFromPreset } from '../presets/init.ts'
import { generateProjectSkill } from '../skill-gen.ts'

/** Resolves the target project root (`--project` or cwd, plus optional `--studio` subpath). */
function resolveTargetRoot(args: IArgs): string {
  /** Base project root. */
  const base = resolve(flag(args, '--project') ?? process.cwd())
  if (!existsSync(base)) {
    throw createPartCliError(PartCliErrorCode.configNotFound, PartCliText.configNotFound(base))
  }
  if (!args.flags.has('--studio')) return base
  /** Studio directory under `<base>/studio`. */
  const studio = join(base, 'studio')
  return existsSync(studio) ? studio : base
}

/** Queries all graph edges referencing a declared `feature:<id>`. */
function queryFeatureEdges(graph: IGraph, featureId: string) {
  /** Target feature node key. */
  const target = `feature:${featureId}`
  /** Edges referencing this feature. */
  const edges = graph.edges.filter((e) => e.to === target || e.from === target)
  return { feature: featureId, consumers: edges.map((e) => e.from), edges }
}

/** Executes one graph query subcommand against `graph`. */
function runGraphQuery(graph: IGraph, what: string | undefined, qArgs: readonly string[]): unknown {
  switch (what) {
    case 'node':
      return queryNode(graph, qArgs[0] ?? '', qArgs[1] ?? '')
    case 'part':
      return queryPart(graph, qArgs[0] ?? '')
    case 'resource':
      return queryResource(graph, qArgs[0] ?? '')
    case 'store':
      return queryStore(graph, qArgs[0] ?? '')
    case 'context':
      return queryContext(graph, qArgs[0] ?? '')
    case 'feature':
      return queryFeatureEdges(graph, qArgs[0] ?? '')
    case 'event':
      return queryEvent(graph, qArgs[0] ?? '', qArgs[1] ?? '', qArgs[2] ?? '')
    case 'trace':
      return queryTrace(graph, qArgs[0] ?? '', qArgs[1] ?? '', qArgs[2] ?? '')
    case 'impact':
      return queryImpact(graph, qArgs[0] ?? '')
    default:
      return queryOverview(graph)
  }
}

/** Runs `partom graph [overview|node|part|resource|store|context|event|trace|impact] ...`. */
export async function graphCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Scanned project and relationship graph. */
  const project = await scanProject(root)
  const graph = buildGraph(project)
  const [, what, ...qArgs] = args.positional
  console.log(JSON.stringify(runGraphQuery(graph, what, qArgs), null, 2))
  return ExitCode.ok
}

/** Runs `partom usage <kind:id>` (alias over `queryImpact`). */
export async function usageCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Scanned project and relationship graph. */
  const project = await scanProject(root)
  const graph = buildGraph(project)
  /** Target unit key (e.g. `store:cart` or `part:button`). */
  const unitKey = args.positional[1] ?? ''
  console.log(JSON.stringify(queryImpact(graph, unitKey), null, 2))
  return ExitCode.ok
}

/**
 * Runs the project's existing typecheck command via child process (never using the TS compiler JS
 * API).
 */
function runProjectTypecheckProcess(root: string): {
  readonly ok: boolean
  readonly output: string
} {
  const pkgPath = join(root, 'package.json')
  let hasTypecheckScript = false
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { scripts?: Record<string, string> }
      hasTypecheckScript = typeof pkg.scripts?.typecheck === 'string'
    } catch {
      hasTypecheckScript = false
    }
  }
  const cmd = hasTypecheckScript ? 'pnpm' : 'bun'
  const cmdArgs = hasTypecheckScript ? ['run', 'typecheck'] : ['check', '-p', 'tsconfig.json']
  const res = spawnSync(cmd, cmdArgs, { cwd: root, encoding: 'utf8' })
  return {
    ok: res.status === 0,
    output: `${res.stdout ?? ''}${res.stderr ?? ''}`.trim()
  }
}

/** Runs `partom check [--project <dir>] [--types]`. */
export async function checkCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Scanned project and relationship graph. */
  const project = await scanProject(root)
  const graph = buildGraph(project)
  /** Combined graph problems and AST/contract findings. */
  const findings = [
    ...graph.problems.map((p) => ({ level: 'error' as const, path: root, message: p })),
    ...checkProject(project, {
      strict: args.flags.has('--strict'),
      appRoot: flag(args, '--app-root')
    })
  ]
  /** Optional external typecheck result when `--types` is requested. */
  let typecheckResult: { readonly ok: boolean; readonly output: string } | undefined
  if (args.flags.has('--types')) {
    typecheckResult = runProjectTypecheckProcess(root)
    if (!typecheckResult.ok) {
      findings.push({
        level: 'error' as const,
        path: root,
        message: `typecheck failed:\n${typecheckResult.output}`
      })
    }
  }
  /** Blocking error findings. */
  const errors = findings.filter((f) => f.level === 'error')
  console.log(
    JSON.stringify(
      {
        ok: errors.length === 0,
        findings,
        ...(typecheckResult === undefined ? {} : { typecheck: typecheckResult })
      },
      null,
      2
    )
  )
  return errors.length === 0 ? ExitCode.ok : ExitCode.problems
}

/** Runs `partom generate` / `partom codegen [--out .generated] [--prod] [--check-only]`. */
export async function codegenCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Output directory for generated React code. */
  const outDir = resolve(flag(args, '--out') ?? join(root, '.generated'))
  /** Production flag strips dev markers. */
  const prod = args.flags.has('--prod')
  /** Scanned project and relationship graph. */
  const project = await scanProject(root)
  const graph = buildGraph(project)
  /** Contract check findings. */
  const findings = checkProject(project)
  /** Blocking errors across graph and check stages. */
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
  /** Written output file paths from `generate`. */
  const written = generate(project, graph, { outDir, dev: !prod }, reactTarget)
  console.log(JSON.stringify({ ok: true, outDir, written }))
  return ExitCode.ok
}

/** Runs `partom edit <command> '<json>' [--project <dir>]`. */
export function editCommand(args: IArgs): number {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Edit command name (e.g. `add-node`, `set-prop`). */
  const commandName = args.positional[1] ?? ''
  /** JSON payload argument. */
  const rawPayload = args.positional[2] ?? '{}'
  /** Parsed edit payload object. */
  const payload = JSON.parse(rawPayload) as Record<string, unknown>
  /** Deterministic edit command result. */
  const result = executeEditCommand(root, commandName, payload)
  console.log(JSON.stringify(result, null, 2))
  return result.ok ? ExitCode.ok : ExitCode.problems
}

/** Runs `partom extract <input.tsx> <output-dir> [--library <name>]`. */
export function extractCommand(args: IArgs): number {
  /** Source React component path. */
  const inputFile = args.positional[1] ?? ''
  /** Output part directory path. */
  const outputDir = args.positional[2] ?? ''
  /** Optional explicit library namespace. */
  const library = flag(args, '--library')
  /** Extraction outcome. */
  const result = extractPartToDir(inputFile, outputDir, library)
  console.log(JSON.stringify({ ok: true, ...result }, null, 2))
  return ExitCode.ok
}

/** Runs `partom mcp [--project <dir>]`. */
export async function mcpCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  await runMcpStdioServer(root)
  return ExitCode.ok
}

/** Runs `partom skill [--project <dir>] [--out <file>]`. */
export async function skillGenCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Generated SKILL.md markdown text. */
  const md = await generateProjectSkill(root)
  /** Optional destination file path. */
  const outFile = flag(args, '--out')
  if (outFile !== undefined) {
    writeFileSync(resolve(outFile), md, 'utf8')
    console.log(JSON.stringify({ ok: true, out: resolve(outFile) }))
  } else {
    console.log(md)
  }
  return ExitCode.ok
}

/**
 * Runs `partom dev [--project <dir>] [--out .generated] [--watch] [--sync|--no-sync]`: runs dev
 * codegen and, when `--watch` is enabled in a linked folder, registers the local dev server with
 * `part-catalog`, sends heartbeats, and pushes debounced local edits with non-destructive conflict
 * detection.
 */
export async function devCommand(args: IArgs): Promise<number> {
  /** Dev flags ensuring `--prod` is not enabled. */
  const devFlags = new Map(args.flags)
  devFlags.delete('--prod')
  const code = await codegenCommand({ ...args, flags: devFlags })
  if (code !== ExitCode.ok || !args.flags.has('--watch')) return code

  /** Target project directory. */
  const cwd = resolveTargetRoot(args)
  /** Whether auto-sync push watching is enabled (default `true` when linked unless `--no-sync`). */
  const syncEnabled = !args.flags.has('--no-sync')
  /** Optional catalog project coordinates resolved from `.partom/config` or `part.project.json`. */
  let serviceUrl = flag(args, '--service') ?? process.env.PARTOM_SERVICE
  let ref:
    | { readonly tenant: string; readonly workspace: string; readonly project: string }
    | undefined
  try {
    const loaded = await loadWorkspaceConfig(cwd)
    serviceUrl = serviceUrl ?? loaded.config.org.catalogUrl
    const firstProj = Object.values(loaded.config.link.projects)[0]
    if (firstProj !== undefined) {
      ref = {
        tenant: loaded.config.org.id,
        workspace: loaded.config.workspace.id,
        project: firstProj.projectId
      }
    }
  } catch {
    const manifestPath = join(cwd, 'part.project.json')
    if (existsSync(manifestPath)) {
      try {
        const m = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
          readonly org?: string
          readonly workspace?: string
          readonly project?: string
        }
        if (m.org && m.workspace && m.project) {
          ref = { tenant: m.org, workspace: m.workspace, project: m.project }
        }
      } catch {
        /* Ignore unreadable manifest. */
      }
    }
  }
  const port = flag(args, '--port') ?? '5179'
  const controller = new LocalLinkSyncController({
    cwd,
    transport: transportFromArgs(args),
    ...(serviceUrl !== undefined ? { serviceUrl } : {}),
    ...(ref !== undefined ? { ref } : {}),
    token: process.env.PARTOM_TOKEN,
    origin: `http://127.0.0.1:${port}`,
    onConflictStop: (report) => {
      console.error(JSON.stringify(report))
    }
  })
  await controller.startHeartbeat()
  if (syncEnabled && ref !== undefined) controller.startPushWatch()
  await new Promise<void>((resolveStop) => {
    process.once('SIGINT', () => {
      void controller.stop().finally(resolveStop)
    })
    process.once('SIGTERM', () => {
      void controller.stop().finally(resolveStop)
    })
  })
  return ExitCode.ok
}

/** Runs `partom build [--project <dir>] [--out .generated]` (prod codegen without dev markers). */
export async function buildCommand(args: IArgs): Promise<number> {
  /** Prod flags forcing `--prod`. */
  const prodFlags = new Map(args.flags)
  prodFlags.set('--prod', true)
  return codegenCommand({ ...args, flags: prodFlags })
}

/**
 * Runs `partom types [--project <dir>] [--out <file>]` generating project `.d.ts` and
 * `part.pages.schema.json`.
 */
export async function typesCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Scanned project. */
  const project = await scanProject(root)
  /** Generated TypeScript declaration text. */
  const dts = generateProjectTypes(project)
  /** Destination `.d.ts` file path. */
  const outFile = resolve(flag(args, '--out') ?? join(root, '.generated', 'project-types.d.ts'))
  mkdirSync(dirname(outFile), { recursive: true })
  writeFileSync(outFile, dts, 'utf8')
  /** Destination per-project page JSON Schema path. */
  const schemaFile = join(root, 'part.pages.schema.json')
  writeFileSync(schemaFile, `${JSON.stringify(generatePageJsonSchema(project), null, 2)}\n`, 'utf8')
  console.log(JSON.stringify({ ok: true, out: outFile, pageSchema: schemaFile }))
  return ExitCode.ok
}

/** Runs `partom init [--preset <id>] <target-dir> [--install]`. */
export function initCommand(args: IArgs): number {
  /** Explicit `--preset` flag value when provided. */
  const presetFlag = flag(args, '--preset')
  /** Preset name or file path. */
  const presetPath = presetFlag ?? args.positional[1] ?? 'minimal-app'
  /** Target project directory. */
  const targetDir = resolve(
    (presetFlag !== undefined ? args.positional[1] : args.positional[2]) ?? '.'
  )
  /** Initialization outcome. */
  const result = initProjectFromPreset({
    presetPath,
    targetDir,
    install: args.flags.has('--install')
  })
  console.log(JSON.stringify(result, null, 2))
  return ExitCode.ok
}

/** Runs `partom preset list | diff <dir> [--preset <path>]`. */
export function presetCommand(args: IArgs): number {
  /** Subcommand (`list` or `diff`). */
  const sub = args.positional[1] ?? 'list'
  if (sub === 'diff') {
    /** Target directory containing `.partom-preset-lock.json`. */
    const targetDir = resolve(args.positional[2] ?? flag(args, '--project') ?? process.cwd())
    /** Optional target preset path or id to compare against. */
    const presetPath = flag(args, '--preset')
    /** Preset diff outcome. */
    const diff = diffPresetAgainstDir({
      targetDir,
      ...(presetPath !== undefined ? { presetPath } : {})
    })
    console.log(JSON.stringify(diff, null, 2))
    return ExitCode.ok
  }
  /** Discovered built-in preset summaries. */
  const presets = existsSync(DEFAULT_PRESETS_DIR)
    ? readdirSync(DEFAULT_PRESETS_DIR)
        .filter((f) => f.endsWith('.preset.json'))
        .map((f) => {
          const { spec } = loadPresetSpec(join(DEFAULT_PRESETS_DIR, f))
          return { id: spec.id, name: spec.name, version: spec.version }
        })
    : []
  console.log(JSON.stringify({ presets }, null, 2))
  return ExitCode.ok
}
