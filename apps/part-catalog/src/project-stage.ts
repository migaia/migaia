/**
 * Project staging: writes a project's committed tree into a temporary folder, with the library
 * projects of its workspace that its config names as `../<id>` beside it. A build, the integrations
 * page and the material center then scan the project the way `partom` does in a local workspace.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { readProjectConfig } from '@migaia/part-host'
import { prefixOf, type IProjectRef } from './project-core.ts'
import { ProjectTreeStore } from './project-tree/index.ts'
import type { ICatalogKv } from './store.ts'
import { ProjectFile } from './text.ts'

/** Shared tree reader. */
const TREE = new ProjectTreeStore()

/** A workspace library the project config names, as `name` and its `../<id>` spec. */
export type IStagedLibrary = { readonly name: string; readonly spec: string }

/** A staged project: its folder inside the stage root and the libraries that were not found. */
export type IStagedProject = {
  /** Stage root holding the project and its library folders; removed by `dropStage`. */
  readonly root: string
  /** Project folder (`<root>/<project>`). */
  readonly dir: string
  /** Tree revision of the project that was written. */
  readonly rev: number
  /** Named workspace libraries with no project in the workspace. */
  readonly missing: readonly IStagedLibrary[]
}

/**
 * Writes the committed tree at `prefix` into `dir` and returns its revision (`0` for a project
 * without commits).
 */
export async function materializeTree(
  kv: ICatalogKv,
  prefix: string,
  dir: string
): Promise<number> {
  /** Current tree head. */
  const head = await TREE.readHead(kv, prefix)
  for (const file of Object.values(head.files)) {
    /** File bytes. */
    const bytes = await TREE.readBlob(kv, prefix, file.hash)
    if (bytes === null) continue
    /** Target path inside `dir`. */
    const dest = join(dir, file.path)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, bytes)
  }
  return head.rev
}

/** Workspace libraries (`../<id>`) the project config in `dir` names. */
function workspaceLibraries(dir: string): IStagedLibrary[] {
  /** Project config read statically. */
  const cfg = readProjectConfig(dir)
  /** Library entries as `[name, spec]`; an array config names each library by its spec. */
  const entries: readonly [string, unknown][] = Array.isArray(cfg.libraries)
    ? cfg.libraries.map((spec) => [spec, spec] as const)
    : Object.entries(cfg.libraries ?? {})
  /** Workspace libraries among the entries. */
  const out: IStagedLibrary[] = []
  for (const [name, spec] of entries) {
    if (typeof spec !== 'string' || !spec.startsWith('../')) continue
    /** Library project id. */
    const id = spec.slice('../'.length).replace(/\/+$/, '')
    if (id.length > 0 && !id.includes('/')) out.push({ name, spec })
  }
  return out
}

/** Library project id of a `../<id>` spec. */
function libraryId(library: IStagedLibrary): string {
  return library.spec.slice('../'.length).replace(/\/+$/, '')
}

/**
 * Stages the project `ref` and the workspace libraries it names. With `identity`, a project that
 * has no `part.project.json` gets one naming the tenant and project, so a scan can run.
 */
export async function stageProject(
  kv: ICatalogKv,
  ref: IProjectRef,
  identity = false
): Promise<IStagedProject> {
  /** Stage root of this staging. */
  const root = mkdtempSync(join(tmpdir(), 'part-catalog-stage-'))
  /** Project folder. */
  const dir = join(root, ref.project)
  mkdirSync(dir, { recursive: true })
  try {
    const rev = await materializeTree(kv, prefixOf(ref), dir)
    if (identity && !existsSync(join(dir, ProjectFile.projectJson))) {
      writeFileSync(
        join(dir, ProjectFile.projectJson),
        JSON.stringify({ org: ref.tenant, project: ref.project })
      )
    }
    /** Named libraries without a project in the workspace. */
    const missing: IStagedLibrary[] = []
    for (const library of workspaceLibraries(dir)) {
      /** Library folder beside the project. */
      const libDir = join(root, libraryId(library))
      /** Library reference in the same workspace. */
      const libRef = { tenant: ref.tenant, workspace: ref.workspace, project: libraryId(library) }
      const libRev = await materializeTree(kv, prefixOf(libRef), libDir)
      if (libRev === 0 && !existsSync(join(libDir, ProjectFile.projectJson))) missing.push(library)
    }
    return { root, dir, rev, missing }
  } catch (error) {
    rmSync(root, { recursive: true, force: true })
    throw error
  }
}

/** Removes the stage root of `staged`. */
export function dropStage(staged: IStagedProject): void {
  rmSync(staged.root, { recursive: true, force: true })
}
