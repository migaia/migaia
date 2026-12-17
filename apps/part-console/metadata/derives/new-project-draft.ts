/**
 * Live preview of the project the new-project wizard is about to create, computed from the form's
 * current field values (passed in as params bound to the form fields).
 */
import { defineDerive } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { buildProjectManifestPreview } from '../helpers/project-manifest.ts'
import { NEW_WORKSPACE } from '../helpers/wizard-workspace.ts'
import { tConsole } from '../messages/console.ts'

/** Form field values the preview reads, bound through `$field` params. */
type INewProjectDraftParams = {
  readonly title?: unknown
  readonly id?: unknown
  readonly preset?: unknown
  readonly scope?: unknown
  readonly themeMode?: unknown
  readonly entryCss?: unknown
  readonly repo?: unknown
  readonly script?: unknown
  /** Chosen workspace, or `__new__` when the wizard creates one. */
  readonly workspace?: unknown
  /** Identifier of the workspace the wizard creates. */
  readonly newWorkspaceId?: unknown
}

/** Workspace the project goes into: the new workspace's identifier, else the chosen one. */
function projectWorkspaceOf(params: INewProjectDraftParams): string {
  return String(
    (params.workspace === NEW_WORKSPACE ? params.newWorkspaceId : params.workspace) ?? ''
  ).trim()
}

/**
 * Package manifest and entry style preview of the draft project. The slug falls back to one derived
 * from the title, then to `project`, so the preview reads well before the id is typed.
 */
export function computeNewProjectDraft(
  stores: { readonly session: Record<string, unknown>; readonly ui: Record<string, unknown> },
  params: INewProjectDraftParams
) {
  /** Typed project id, or the title's slug while the id is empty. */
  const slug =
    String(params.id ?? '').trim() ||
    (String(params.title ?? '').trim() !== ''
      ? deriveSlugFromTitle(String(params.title), 'proj')
      : 'project')
  /** Scope an empty package scope falls back to. */
  const fallbackScope = projectWorkspaceOf(params)
  /** Language of the session. */
  const locale = String(stores.session.locale ?? '')
  return {
    scopePlaceholder:
      fallbackScope === ''
        ? tConsole(locale, 'project.scopePlaceholder')
        : formatMessage(tConsole(locale, 'project.scopeDefault'), { scope: fallbackScope }),
    derivedManifestPreview: buildProjectManifestPreview(
      fallbackScope,
      slug,
      String(params.preset || 'nova-zinc'),
      {
        newProjectScope: params.scope,
        newProjectThemeMode: params.themeMode,
        newProjectEntryCss: params.entryCss,
        newProjectRepoUrl: params.repo,
        newProjectCustomScript: params.script
      },
      stores.ui.newProjectKind
    )
  }
}

export default defineDerive({
  reads: ['session', 'ui'],
  compute: 'computeNewProjectDraft'
})
