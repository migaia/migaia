/**
 * Live preview of the project the new-project wizard is about to create, computed from the form's
 * current field values (passed in as params bound to the form fields).
 */
import { defineDerive } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { buildProjectManifestPreview, draftPackageName } from '../helpers/project-manifest.ts'
import { openWorkspaceMonorepo } from '../helpers/wizard-workspace.ts'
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
  /** Chosen package manager; bun unlocks bun fmt and bun check. */
  readonly packageManager?: unknown
}

/**
 * Package manifest and entry style preview of the draft project. The slug falls back to one derived
 * from the title, then to `project`, so the preview reads well before the id is typed.
 */
export function computeNewProjectDraft(
  stores: {
    readonly session: Record<string, unknown>
    readonly ui: Record<string, unknown>
    readonly catalog: Record<string, unknown>
  },
  params: INewProjectDraftParams = {}
) {
  /** Typed project id, or the title's slug while the id is empty. */
  const slug =
    String(params.id ?? '').trim() ||
    (String(params.title ?? '').trim() !== ''
      ? deriveSlugFromTitle(String(params.title), 'proj')
      : 'project')
  /** Npm scope of the open workspace when it is a monorepo root, else empty. */
  const monorepoScope = openWorkspaceMonorepo(stores.catalog)?.scope ?? ''
  /** Language of the session. */
  const locale = String(stores.session.locale ?? '')
  /** Whether the draft uses bun, whose own formatter and type checker the toolchain step offers. */
  const isBun = params.packageManager === 'bun'
  return {
    isBun,
    notBun: !isBun,
    inMonorepo: monorepoScope !== '',
    notMonorepo: monorepoScope === '',
    packageName: draftPackageName(monorepoScope, params.scope, slug),
    packageNameText: formatMessage(tConsole(locale, 'project.monorepoPackageName'), {
      name: draftPackageName(monorepoScope, params.scope, slug)
    }),
    scopePlaceholder: tConsole(locale, 'project.scopePlaceholder'),
    derivedManifestPreview: buildProjectManifestPreview(
      monorepoScope,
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
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeNewProjectDraft'
})
