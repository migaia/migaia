/**
 * Studio session for `apps/part-editor`: assembles the unified `@migaia/part-host/sdk` `PartHost`
 * with configurable plugins (`domCodegenPlugin({...})`, `reactCodegenPlugin({...})`,
 * `layoutsCodegenPlugin({...})`, `shadcnCodegenPlugin({...})`, `routerCodegenPlugin({...})`,
 * `studioCodegenPlugin({...})`) for `<org|tenant>/<project>` and `<org|tenant>/<project>/studio`.
 */
import { join, resolve, sep } from 'node:path'
import {
  createPartHost,
  queryOverview,
  type ICodegenFinding,
  type ICodegenGraph,
  type ICodegenProject,
  type IGenerateOptions,
  type IPartGraphQuery,
  type IPartHost,
  type IPartHostPlugin
} from '@migaia/part-host'
import { layoutsPlugin } from '@migaia/part-layouts'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { routerPlugin } from '@migaia/part-plugin-router'
import { shadcnPlugin } from '@migaia/part-plugin-shadcn'
import { studioPlugin } from '@migaia/part-plugin-studio'

/** Valid single path segment pattern for `<org|tenant>` and `<project>` slugs. */
const SAFE_SLUG = /^[a-z0-9][a-z0-9_-]*$/i

/** Resolved filesystem boundaries for `<org|tenant>/<project>` and its self-hosted `studio`. */
export type IStudioWorkspacePaths = {
  readonly org: string
  readonly project: string
  readonly appRoot: string
  readonly studioRoot: string
}

/** Which metadata tree an editor session operation targets. */
export type IEditorTargetMode = 'app' | 'studio'

/** Complete inspection snapshot returned for either the target app or its self-hosted studio. */
export type IEditorInspectionResult = {
  readonly mode: IEditorTargetMode
  readonly root: string
  readonly project: ICodegenProject
  readonly graph: ICodegenGraph
  readonly findings: readonly ICodegenFinding[]
  readonly overview: ReturnType<typeof queryOverview>
}

/**
 * Resolves `<workspaceRoot>/<org>/<project>` and `<workspaceRoot>/<org>/<project>/studio`,
 * rejecting traversal segments or invalid slugs at the boundary.
 */
export function resolveStudioWorkspace(
  workspaceRoot: string,
  org: string,
  project: string
): IStudioWorkspacePaths {
  if (!SAFE_SLUG.test(org)) {
    throw new RangeError(`invalid org/tenant slug "${org}"`)
  }
  if (!SAFE_SLUG.test(project)) {
    throw new RangeError(`invalid project slug "${project}"`)
  }
  /** Canonical workspace root directory. */
  const base = resolve(workspaceRoot)
  /** Target application metadata root `<base>/<org>/<project>`. */
  const appRoot = resolve(base, org, project)
  if (!appRoot.startsWith(`${base}${sep}`)) {
    throw new RangeError(`resolved project root "${appRoot}" escapes workspace "${base}"`)
  }
  return {
    org,
    project,
    appRoot,
    studioRoot: join(appRoot, 'studio')
  }
}

/**
 * Creates a unified `PartHost` preloaded with configurable core plugins (`domCodegenPlugin`,
 * `reactCodegenPlugin`, `layoutsCodegenPlugin`, `shadcnCodegenPlugin`, `routerCodegenPlugin`,
 * `studioCodegenPlugin`). Extra library plugins (charts, graphics, antd, formily, antv, element)
 * can be passed via `extraPlugins`.
 */
export function createEditorPartHost(
  extraPlugins: readonly IPartHostPlugin[] = []
): Promise<IPartHost> {
  return createPartHost({
    plugins: [
      domPlugin({ strictObserverThreshold: true }),
      reactPlugin({ devMarkers: true }),
      layoutsPlugin(),
      shadcnPlugin({ heavySubpaths: true }),
      routerPlugin(),
      studioPlugin({ enforceNamespace: true }),
      ...extraPlugins
    ]
  })
}

/**
 * Stateful editor session managing both `<org>/<project>` (target app) and `<org>/<project>/studio`
 * (self-hosted editor) through the single unified `PartHost`.
 */
export class EditorCodegenSession {
  /** Resolved `<org>/<project>` and `<org>/<project>/studio` paths. */
  readonly #paths: IStudioWorkspacePaths
  /** Underlying unified `PartHost`. */
  readonly #host: IPartHost

  /** Creates a session bound to `paths` and an initialized `PartHost`. */
  constructor(paths: IStudioWorkspacePaths, host: IPartHost) {
    this.#paths = paths
    this.#host = host
  }

  /** Opens a new editor session for `<workspaceRoot>/<org>/<project>`. */
  static async open(
    workspaceRoot: string,
    org: string,
    project: string,
    extraPlugins: readonly IPartHostPlugin[] = []
  ): Promise<EditorCodegenSession> {
    /** Validated workspace paths. */
    const paths = resolveStudioWorkspace(workspaceRoot, org, project)
    /** Assembled unified PartHost with DOM + React + UI + Studio plugins. */
    const host = await createEditorPartHost(extraPlugins)
    return new EditorCodegenSession(paths, host)
  }

  /** Returns the validated `<org>/<project>` and `<org>/<project>/studio` workspace paths. */
  get paths(): IStudioWorkspacePaths {
    return this.#paths
  }

  /** Resolves the filesystem root for `mode` (`app` or `studio`). */
  rootFor(mode: IEditorTargetMode): string {
    return mode === 'studio' ? this.#paths.studioRoot : this.#paths.appRoot
  }

  /** Scans, graphs, and checks either the target app or its self-hosted studio metadata. */
  inspect(mode: IEditorTargetMode): IEditorInspectionResult {
    /** Metadata root directory for `mode`. */
    const root = this.rootFor(mode)
    /** Scanned project metadata. */
    const project = this.#host.scan(root)
    /** Point-line-surface capability graph. */
    const graph = this.#host.graph(project)
    /** Built-in AST findings + plugin `check` pipeline findings. */
    const findings = this.#host.check(project, graph)
    return {
      mode,
      root,
      project,
      graph,
      findings,
      overview: queryOverview(graph)
    }
  }

  /** Executes an Agent/developer capability graph query against `app` or `studio`. */
  query(mode: IEditorTargetMode, request: IPartGraphQuery): unknown {
    /** Scanned project for `mode`. */
    const project = this.#host.scan(this.rootFor(mode))
    /** Capability graph for `mode`. */
    const graph = this.#host.graph(project)
    return this.#host.query(graph, request)
  }

  /** Emits generated TSX + manifest files for `mode` when contract checks have zero errors. */
  generate(
    mode: IEditorTargetMode,
    options: Partial<IGenerateOptions> & { readonly target?: string } = {}
  ): {
    readonly ok: boolean
    readonly findings: readonly ICodegenFinding[]
    readonly written: string[]
  } {
    /** Full inspection result before code emission. */
    const inspected = this.inspect(mode)
    /** Blocking errors across graph consistency and check pipelines. */
    const errors: ICodegenFinding[] = [
      ...inspected.graph.problems.map((message) => ({
        level: 'error' as const,
        path: inspected.root,
        message
      })),
      ...inspected.findings.filter((finding) => finding.level === 'error')
    ]
    if (errors.length > 0) {
      return {
        ok: false,
        findings: [...errors, ...inspected.findings.filter((f) => f.level === 'warning')],
        written: []
      }
    }
    /** Resolved output directory (defaults to `<root>/.generated`). */
    const outDir = options.outDir ?? join(inspected.root, '.generated')
    /** Written file paths returned by `PartHost.codegen.generate`. */
    const written = this.#host.codegen.generate(inspected.project, inspected.graph, {
      ...options,
      outDir,
      dev: options.dev ?? true
    })
    return { ok: true, findings: inspected.findings, written }
  }

  /** Disposes the underlying unified `PartHost` and all plugins. */
  async dispose(): Promise<void> {
    await this.#host.dispose()
  }
}
