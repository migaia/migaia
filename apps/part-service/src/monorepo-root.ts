/**
 * Root files of a monorepo workspace, rendered from its stored settings: the root `package.json`
 * (workspace globs, pinned package manager, the lint and format tools, scripts that run across the
 * packages), `pnpm-workspace.yaml` for pnpm, and the lint, format, registry and git configs its
 * packages leave out. The settings are the one source; the files are derived on every read.
 */
import { GIT_INCLUDE_SCRIPT } from './project-config-files.ts'
import {
  NODE_ENGINE,
  ProjectPackageManager,
  rootConfigFiles,
  toolDevDependencies,
  type IProjectTools
} from './project-starter.ts'
import type { IWorkspaceMonorepo } from './toolchain-input.ts'

/** One rendered root file. */
export type IMonorepoRootFile = { readonly path: string; readonly text: string }

/** Folder glob of the packages; a project `p` of the workspace lives at `packages/p`. */
const PACKAGES_GLOB = 'packages/*'

/** UTF-8 decoder of the shared config file renderers' bytes. */
const DECODER = new TextDecoder()

/**
 * Command that runs every package's `typecheck` script, per package manager. Fixed table of the
 * four managers the platform offers.
 */
const RECURSIVE_TYPECHECK: Readonly<Record<keyof typeof ProjectPackageManager, string>> = {
  pnpm: 'pnpm -r run typecheck',
  npm: 'npm run typecheck --workspaces --if-present',
  bun: "bun run --filter '*' typecheck",
  aube: 'aube run -r typecheck'
}

/** Tool choices of the monorepo's toolchain, as the shared config renderers take them. */
function toolsOf(monorepo: IWorkspaceMonorepo): IProjectTools {
  /** Root toolchain. */
  const toolchain = monorepo.toolchain
  return {
    lint: toolchain.lint ?? true,
    format: toolchain.format ?? true,
    bunFormat: toolchain.formatter === 'bun',
    bunCheck: toolchain.typeChecker === 'bun',
    oxlintCheck: toolchain.typeChecker === 'oxlint',
    bunConfig: toolchain.packageManager === 'bun',
    gitInclude: (toolchain.gitConfig?.length ?? 0) > 0
  }
}

/** Root `scripts`: lint and format over the packages, every package's type check, git include. */
function rootScripts(
  manager: keyof typeof ProjectPackageManager,
  tools: IProjectTools
): Record<string, string> {
  return {
    ...(tools.lint ? { lint: 'oxlint packages' } : {}),
    ...(tools.format ? { fmt: tools.bunFormat ? 'bun fmt packages' : 'oxfmt packages' } : {}),
    typecheck: RECURSIVE_TYPECHECK[manager],
    ...(tools.gitInclude ? { prepare: GIT_INCLUDE_SCRIPT } : {})
  }
}

/** Renders the root files of `monorepo`, in a stable order: manifest first, then configs. */
export function renderMonorepoRoot(monorepo: IWorkspaceMonorepo): readonly IMonorepoRootFile[] {
  /** Pinned package manager. */
  const manager = monorepo.toolchain.packageManager ?? 'pnpm'
  /** Tool choices. */
  const tools = toolsOf(monorepo)
  /** Root manifest. */
  const manifest = {
    name: `@${monorepo.scope}/monorepo`,
    private: true,
    workspaces: [PACKAGES_GLOB],
    ...(monorepo.repository === undefined
      ? {}
      : { repository: { type: 'git', url: monorepo.repository } }),
    engines: { node: NODE_ENGINE, [manager]: ProjectPackageManager[manager].engine },
    packageManager: ProjectPackageManager[manager].pin,
    scripts: rootScripts(manager, tools),
    devDependencies: toolDevDependencies(tools)
  }
  /** Rendered files. */
  const out: IMonorepoRootFile[] = [
    { path: 'package.json', text: `${JSON.stringify(manifest, null, 2)}\n` }
  ]
  if (manager === 'pnpm')
    out.push({ path: 'pnpm-workspace.yaml', text: `packages:\n  - '${PACKAGES_GLOB}'\n` })
  for (const file of rootConfigFiles(tools, monorepo.toolchain))
    out.push({ path: file.path, text: DECODER.decode(file.bytes) })
  return out
}
