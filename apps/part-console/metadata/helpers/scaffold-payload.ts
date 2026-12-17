/** Request bodies the new-project and new-workspace dialogs send for their toolchain settings. */
import { defineHelper } from '@migaia/part-host'
import { parseCustomScripts } from './action-utils.ts'
import { toolchainPayload } from './wizard-config.ts'

/**
 * Scaffold request of the wizard's `values` and `ui` rows. A package of a monorepo workspace sends
 * only package-level choices (preset, kind, style, custom scripts): its scope, toolchain,
 * registries, git settings and repository come from the workspace root, and the service refuses
 * them per package. Outside a monorepo the project sends its own scope, repository and toolchain.
 */
export function scaffoldPayload(
  values: Readonly<Record<string, unknown>>,
  ui: Readonly<Record<string, unknown>>,
  inMonorepo: boolean
): Record<string, unknown> {
  /** Project kind chosen in the wizard. */
  const projectKind = String(ui.newProjectKind || 'app')
  /** Custom scripts of the form. */
  const customScripts = parseCustomScripts(String(values.newProjectCustomScript ?? ''))
  return {
    presetId: String(values.newProjectPreset ?? '').trim() || 'nova-zinc',
    projectKind,
    themeStrategy: {
      mode: String(values.newProjectThemeMode || 'hybrid'),
      entryCss: String(values.newProjectEntryCss || 'root.css')
    },
    private: projectKind !== 'library' && projectKind !== 'lib',
    sideEffects: false,
    ...(Object.keys(customScripts).length > 0 ? { customScripts } : {}),
    ...(inMonorepo ? {} : standalonePayload(values, ui))
  }
}

/** Scope, repository and toolchain a standalone project sends with its scaffold. */
function standalonePayload(
  values: Readonly<Record<string, unknown>>,
  ui: Readonly<Record<string, unknown>>
): Record<string, unknown> {
  /** Package scope without its `@`. */
  const scope = String(values.newProjectScope ?? '')
    .trim()
    .replace(/^@+/, '')
  /** Repository address. */
  const repository = String(values.newProjectRepoUrl ?? '').trim()
  return {
    ...(scope !== '' ? { packageScope: scope } : {}),
    ...(repository !== '' ? { repository } : {}),
    ...toolchainPayload(values, ui)
  }
}

/**
 * `monorepo` settings of `org.createWorkspace` from the root form's `values` and the shared `ui`
 * rows: the scope, the toolchain, aliases as pattern and target rows, and the repository.
 */
export function monorepoPayload(
  values: Readonly<Record<string, unknown>>,
  ui: Readonly<Record<string, unknown>>,
  scope: string
): Record<string, unknown> {
  /** Toolchain as a project scaffold sends it (aliases as a pattern-to-target map). */
  const { pathAliases, ...tools } = toolchainPayload(values, ui)
  /** Repository address. */
  const repository = String(values.newProjectRepoUrl ?? '').trim()
  return {
    scope,
    ...tools,
    ...(pathAliases !== undefined
      ? {
          pathAliases: Object.entries(pathAliases as Record<string, string>).map(
            ([pattern, target]) => ({ pattern, target })
          )
        }
      : {}),
    ...(repository !== '' ? { repository } : {})
  }
}

export default defineHelper({})
