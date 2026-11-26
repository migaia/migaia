/**
 * Studio session for `apps/part-editor`: inspects, queries, and generates `<org|tenant>/<project>`
 * and `<org|tenant>/<project>/studio` via `@migaia/part-host` and `@migaia/part-plugin-react`.
 */
import { join, resolve, sep } from 'node:path'
import {
  buildGraph,
  checkProject,
  generate,
  queryImpact,
  queryNode,
  queryOverview,
  queryTrace,
  scanProject,
  type IFinding,
  type IGenerateOptions,
  type IGraph,
  type IProject
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import { PartEditorErrorCode, tagEditorError } from './error-code.ts'
import { WorkspaceText } from './text.ts'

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

/** Supported Agent/editor capability graph query requests. */
export type IEditorGraphQuery =
  | { readonly kind: 'overview' }
  | { readonly kind: 'node'; readonly pageId: string; readonly nodeId: string }
  | {
      readonly kind: 'trace'
      readonly pageId: string
      readonly nodeId: string
      readonly event: string
    }
  | { readonly kind: 'impact'; readonly unitKey: string }

/** Complete inspection snapshot returned for either the target app or its self-hosted studio. */
export type IEditorInspectionResult = {
  readonly mode: IEditorTargetMode
  readonly root: string
  readonly project: IProject
  readonly graph: IGraph
  readonly findings: readonly IFinding[]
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
    throw tagEditorError(
      new RangeError(WorkspaceText.invalidSlug('org/tenant', org)),
      PartEditorErrorCode.invalidSlug
    )
  }
  if (!SAFE_SLUG.test(project)) {
    throw tagEditorError(
      new RangeError(WorkspaceText.invalidSlug('project', project)),
      PartEditorErrorCode.invalidSlug
    )
  }
  /** Canonical workspace root directory. */
  const base = resolve(workspaceRoot)
  /** Target application metadata root `<base>/<org>/<project>`. */
  const appRoot = resolve(base, org, project)
  if (!appRoot.startsWith(`${base}${sep}`)) {
    throw tagEditorError(
      new RangeError(WorkspaceText.workspaceEscape(appRoot, base)),
      PartEditorErrorCode.workspaceEscape
    )
  }
  return {
    org,
    project,
    appRoot,
    studioRoot: join(appRoot, 'studio')
  }
}

/**
 * Stateful editor session managing both `<org>/<project>` (target app) and `<org>/<project>/studio`
 * (self-hosted editor) through `@migaia/part-host`.
 */
export class EditorCodegenSession {
  /** Resolved `<org>/<project>` and `<org>/<project>/studio` paths. */
  readonly #paths: IStudioWorkspacePaths

  /** Creates a session bound to validated workspace paths. */
  constructor(paths: IStudioWorkspacePaths) {
    this.#paths = paths
  }

  /** Opens a new editor session for `<workspaceRoot>/<org>/<project>`. */
  static open(workspaceRoot: string, org: string, project: string): EditorCodegenSession {
    /** Validated workspace paths. */
    const paths = resolveStudioWorkspace(workspaceRoot, org, project)
    return new EditorCodegenSession(paths)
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
  async inspect(mode: IEditorTargetMode): Promise<IEditorInspectionResult> {
    /** Metadata root directory for `mode`. */
    const root = this.rootFor(mode)
    /** Scanned project metadata. */
    const project = await scanProject(root)
    /** Point-line-surface capability graph. */
    const graph = buildGraph(project)
    /** Built-in AST findings and plugin checks. */
    const findings = checkProject(project)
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
  async query(mode: IEditorTargetMode, request: IEditorGraphQuery): Promise<unknown> {
    /** Scanned project for `mode`. */
    const project = await scanProject(this.rootFor(mode))
    /** Capability graph for `mode`. */
    const graph = buildGraph(project)
    if (request.kind === 'overview') return queryOverview(graph)
    if (request.kind === 'node') return queryNode(graph, request.pageId, request.nodeId)
    if (request.kind === 'trace') {
      return queryTrace(graph, request.pageId, request.nodeId, request.event)
    }
    return queryImpact(graph, request.unitKey)
  }

  /** Emits generated TSX files for `mode` when contract checks have zero errors. */
  async generate(
    mode: IEditorTargetMode,
    options: Partial<IGenerateOptions> = {}
  ): Promise<{
    readonly ok: boolean
    readonly findings: readonly IFinding[]
    readonly written: string[]
  }> {
    /** Full inspection result before code emission. */
    const inspected = await this.inspect(mode)
    /** Blocking errors across graph consistency and check pipelines. */
    const errors: IFinding[] = [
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
    /** Written file paths returned by `@migaia/part-host` `generate`. */
    const written = generate(
      inspected.project,
      inspected.graph,
      { ...options, outDir, dev: options.dev ?? true },
      reactTarget
    )
    return { ok: true, findings: inspected.findings, written }
  }
}
