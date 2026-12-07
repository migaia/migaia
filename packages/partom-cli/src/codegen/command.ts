/**
 * Tianshu CLI command implementations for `generate`/`codegen`, `check`, `graph`, `usage`, `edit`,
 * `extract`, `mcp`, `skill`, `init`, `preset`, and `types`.
 */
import { spawnSync } from 'node:child_process'
import { transportFromArgs } from '../sync/command.ts'
import { LocalLinkSyncController } from '../sync/dev-link.ts'
import { loadWorkspaceConfig } from '../sync/workspace-config.ts'
import { startLocalProjectDevServer, type IRunningLocalDevServer } from './dev-server.ts'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import {
  buildGraph,
  buildProdStaticApp,
  checkProject,
  editOptionsFor,
  executeEditCommand,
  generatePageJsonSchema,
  generateProject,
  generateProjectTypes,
  queryImpact,
  scanProject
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
import {
  generateProjectSkill,
  renderProjectSkillFiles,
  SKILL_REFERENCES_DIR
} from '../skill-gen.ts'
import { executeCliGraphQuery, executeSourcesQuery } from './graph-query.ts'

/** Resolves the target project root (`--project` or cwd, plus optional `--studio` subpath). */
export function resolveTargetRoot(args: IArgs): string {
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

/**
 * Runs `partom graph [overview|node|part|resource|store|context|event|trace|impact|steps|sources]
 * ...`.
 */
export async function graphCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Scanned project and relationship graph. */
  const project = await scanProject(root)
  const graph = buildGraph(project)
  const [, what, ...qArgs] = args.positional
  /** Resolved JSON-serializable query payload (throws coded USAGE_INVALID if invalid/missing). */
  const result =
    what === 'sources'
      ? executeSourcesQuery(project, qArgs)
      : executeCliGraphQuery(graph, what, qArgs)
  console.log(JSON.stringify(result, null, 2))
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
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>
      }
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
    ...graph.problems.map((p) => ({
      level: 'error' as const,
      path: root,
      message: p
    })),
    ...checkProject(project, {
      ...(args.flags.has('--strict') ? { strict: true } : {}),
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
  /** Whether `--check-only` skips code emission. */
  const checkOnly = args.flags.has('--check-only')
  /** Outcome of the canonical `@migaia/part-host` `scan -> graph -> check -> generate` pipeline. */
  const result = await generateProject({
    projectDir: root,
    outDir,
    target: reactTarget,
    dev: !prod,
    checkOnly,
    throwOnError: false
  })
  if (!result.ok) {
    console.log(JSON.stringify({ ok: false, findings: result.findings }, null, 2))
    return ExitCode.problems
  }
  if (checkOnly) {
    console.log(JSON.stringify({ ok: true, warnings: result.findings.length }))
    return ExitCode.ok
  }
  console.log(
    JSON.stringify({
      ok: true,
      outDir: result.outDir ?? outDir,
      written: result.written
    })
  )
  return ExitCode.ok
}

/** Runs `partom edit <command> '<json>' [--project <dir>]`. */
export async function editCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Edit command name (e.g. `add-node`, `set-prop`). */
  const commandName = args.positional[1] ?? ''
  /** JSON payload argument. */
  const rawPayload = args.positional[2] ?? '{}'
  /** Parsed edit payload object. */
  const payload = JSON.parse(rawPayload) as Record<string, unknown>
  /** Deterministic edit command result. */
  const result = executeEditCommand(
    root,
    commandName,
    payload,
    await editOptionsFor(root, commandName, payload)
  )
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

/**
 * Runs `partom skill [--project <dir>] [--out <file> | --dir <folder>]`: prints or writes the
 * workflow summary, or writes the whole skill folder; `--out` with `--dir` is USAGE_INVALID.
 */
export async function skillGenCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Optional destination file path. */
  const outFile = flag(args, '--out')
  /** Optional skill folder. */
  const dir = flag(args, '--dir')
  if (dir !== undefined && outFile !== undefined)
    throw createPartCliError(PartCliErrorCode.usageInvalid, PartCliText.usage)
  if (dir !== undefined) return writeSkillFolder(root, resolve(dir))
  /** Generated SKILL.md markdown text. */
  const md = await generateProjectSkill(root)
  if (outFile !== undefined) {
    writeFileSync(resolve(outFile), md, 'utf8')
    console.log(JSON.stringify({ ok: true, out: resolve(outFile) }))
  } else {
    console.log(md)
  }
  return ExitCode.ok
}

/**
 * Writes the project skill folder of `root` into `dir`: rebuilds `references/` (the generator owns
 * it, so kinds that disappeared leave no file) and overwrites the entry and `llms.txt`; other files
 * in `dir` stay.
 */
async function writeSkillFolder(root: string, dir: string): Promise<number> {
  /** Files to write. */
  const files = renderProjectSkillFiles(await scanProject(root))
  rmSync(join(dir, SKILL_REFERENCES_DIR), { recursive: true, force: true })
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true })
    writeFileSync(join(dir, rel), text, 'utf8')
  }
  console.log(JSON.stringify({ ok: true, dir, files: Object.keys(files) }))
  return ExitCode.ok
}

/**
 * Runs `partom dev [--project <dir>] [--out .generated] [--watch] [--sync|--no-sync]`: runs dev
 * codegen and, when `--watch` is enabled, starts real programmatic Vite dev server(s) for EVERY
 * linked project in `.partom/config` (or the single project named by `--project`), waits for `GET
 * /__part/graph` HTTP 200, and ONLY THEN registers dev sessions with `part-service` and starts
 * debounced non-destructive `--sync` push watching.
 */
export async function devCommand(args: IArgs): Promise<number> {
  /**
   * Target workspace/project directory (`--root` takes precedence over `--project` for
   * multi-project workspaces).
   */
  const cwd = resolve(flag(args, '--root') ?? resolveTargetRoot(args))
  if (!args.flags.has('--watch')) {
    /** Dev flags ensuring `--prod` is not enabled. */
    const devFlags = new Map(args.flags)
    devFlags.delete('--prod')
    return codegenCommand({ ...args, flags: devFlags })
  }
  /** Optional explicit `--project` filter. */
  const explicitProject = flag(args, '--project')
  /** Whether auto-sync push watching is enabled (default `true` when linked unless `--no-sync`). */
  const syncEnabled = !args.flags.has('--no-sync')
  /** Base port for the first dev server (`0` for ephemeral). */
  const basePort = Number.parseInt(flag(args, '--port') ?? '5179', 10)
  /** Target projects to serve, register, and watch. */
  const targets: {
    readonly dir: string
    readonly serviceUrl?: string
    readonly allowedOrigins?: readonly string[]
    readonly ref?: {
      readonly tenant: string
      readonly workspace: string
      readonly project: string
    }
  }[] = []

  try {
    const loaded = await loadWorkspaceConfig(cwd)
    const serviceUrl =
      flag(args, '--service') ?? process.env.PARTOM_SERVICE ?? loaded.config.org.catalogUrl
    const configuredOrigins = [
      loaded.config.org.consoleOrigin,
      loaded.config.org.editorOrigin,
      process.env.PARTOM_CONSOLE_ORIGIN,
      process.env.PARTOM_EDITOR_ORIGIN
    ].filter((origin): origin is string => typeof origin === 'string' && origin.length > 0)
    for (const entry of Object.values(loaded.config.link.projects)) {
      if (
        explicitProject !== undefined &&
        entry.projectId !== explicitProject &&
        resolve(cwd, entry.dir) !== resolve(explicitProject)
      ) {
        continue
      }
      targets.push({
        dir: resolve(cwd, entry.dir),
        serviceUrl,
        ...(configuredOrigins.length > 0 ? { allowedOrigins: configuredOrigins } : {}),
        ref: {
          tenant: loaded.config.org.id,
          workspace: loaded.config.workspace.id,
          project: entry.projectId
        }
      })
    }
  } catch {
    const manifestPath = join(cwd, 'part.project.json')
    let ref:
      | {
          readonly tenant: string
          readonly workspace: string
          readonly project: string
        }
      | undefined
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
    targets.push({
      dir: cwd,
      serviceUrl: flag(args, '--service') ?? process.env.PARTOM_SERVICE,
      ...(ref !== undefined ? { ref } : {})
    })
  }

  const servers: IRunningLocalDevServer[] = []
  const controllers: LocalLinkSyncController[] = []
  const transport = transportFromArgs(args)

  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i]!
    const port = basePort === 0 ? 0 : basePort + i
    const running = await startLocalProjectDevServer({
      projectDir: target.dir,
      port,
      ...(target.allowedOrigins !== undefined ? { allowedOrigins: target.allowedOrigins } : {}),
      ...(target.ref !== undefined
        ? { org: target.ref.workspace, projectId: target.ref.project }
        : {})
    })
    servers.push(running)
    const controller = new LocalLinkSyncController({
      cwd: target.dir,
      transport,
      ...(target.serviceUrl !== undefined ? { serviceUrl: target.serviceUrl } : {}),
      ...(target.ref !== undefined ? { ref: target.ref } : {}),
      token: process.env.PARTOM_TOKEN,
      origin: running.origin,
      onConflictStop: (report) => {
        console.error(JSON.stringify(report))
      }
    })
    await controller.startHeartbeat()
    // Ready means a linked catalog already lists this dev session, not only that Vite listens.
    console.log(
      JSON.stringify({
        ok: true,
        event: 'dev-server-ready',
        project: running.projectId,
        origin: running.origin,
        dir: target.dir
      })
    )
    if (syncEnabled && target.ref !== undefined) controller.startPushWatch()
    controllers.push(controller)
  }

  await new Promise<void>((resolveStop) => {
    process.once('SIGINT', () => {
      void Promise.all([
        ...controllers.map((c) => c.stop()),
        ...servers.map((s) => s.close())
      ]).finally(resolveStop)
    })
    process.once('SIGTERM', () => {
      void Promise.all([
        ...controllers.map((c) => c.stop()),
        ...servers.map((s) => s.close())
      ]).finally(resolveStop)
    })
  })
  return ExitCode.ok
}

/** Runs `partom build [--project <dir>] [--out dist] [--strict]` via canonical `buildProdStaticApp`. */
export async function buildCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Output directory for the static production bundle. */
  const outDir = resolve(flag(args, '--out') ?? join(root, 'dist'))
  /** Build static production app using `@migaia/part-host`'s canonical pipeline. */
  const result = await buildProdStaticApp({
    projectDir: root,
    outDir,
    target: reactTarget,
    ...(args.flags.has('--strict') ? { strict: true } : {})
  })
  console.log(
    JSON.stringify({
      ok: true,
      outDir: result.outDir,
      indexHtmlPath: result.indexHtmlPath,
      files: result.files.map((f) => f.path),
      diagnostics: result.diagnostics
    })
  )
  return ExitCode.ok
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
