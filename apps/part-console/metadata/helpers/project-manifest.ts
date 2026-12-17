/** Pure live manifest + CSS preview builder for the Create Project wizard. */
import {
  defineHelper,
  deriveProjectPackageManifest,
  deriveThemeCssEntries
} from '@migaia/part-host'

/**
 * Computes the formatted `package.json` + entry CSS preview string for a project draft, naming the
 * package as the service will: `@<monorepoScope>/<slug>` in a monorepo workspace, else
 * `@<scope>/<slug>` when the form names a scope, else the slug alone.
 */
export function buildProjectManifestPreview(
  monorepoScope: string,
  slug: string,
  presetId: string,
  forms: Record<string, unknown>,
  kind: unknown
): string {
  const pkgKind = kind === 'library' ? 'library' : 'app'
  const themeMode =
    forms.newProjectThemeMode === 'global-style' || forms.newProjectThemeMode === 'style-hooks'
      ? forms.newProjectThemeMode
      : 'hybrid'
  const entryCss = forms.newProjectEntryCss === 'main.css' ? 'main.css' : 'root.css'
  const repoUrl = String(forms.newProjectRepoUrl ?? '').trim()
  const rawScript = String(forms.newProjectCustomScript ?? '').trim()
  const eqIdx = rawScript.indexOf('=')
  const customScripts =
    eqIdx > 0
      ? { [rawScript.slice(0, eqIdx).trim()]: rawScript.slice(eqIdx + 1).trim() }
      : undefined
  const strategy = {
    mode: themeMode,
    entryCss,
    tokenCss: 'token.css',
    importTokensInEntry: true,
    tailwind: true
  } as const
  const m = deriveProjectPackageManifest({
    packageName: draftPackageName(monorepoScope, forms.newProjectScope, slug),
    projectKind: pkgKind,
    presetId,
    plugins: ['@migaia/part-plugin-shadcn'],
    themeStrategy: strategy,
    ...(repoUrl !== '' ? { repository: { type: 'git' as const, url: repoUrl } } : {}),
    ...(customScripts !== undefined ? { customScripts } : {})
  })
  const css = deriveThemeCssEntries({
    strategy,
    tokens: { '--bg': 'oklch(0.20 0.02 262)', '--text': 'oklch(0.98 0.005 85)' }
  })
  const pkgJson = {
    name: m.name,
    private: m.private,
    type: m.type,
    sideEffects: m.sideEffects,
    ...(m.repository !== undefined ? { repository: m.repository } : {}),
    ...(m.exports !== undefined ? { exports: m.exports } : {}),
    scripts: m.scripts,
    dependencies: m.dependencies,
    ...(m.peerDependencies !== undefined ? { peerDependencies: m.peerDependencies } : {}),
    overrides: m.overrides
  }
  return `${JSON.stringify(pkgJson, null, 2)}\n\n/* ${entryCss} */\n${css[entryCss] ?? ''}`
}

/**
 * Package name of a draft project: the monorepo scope when there is one, else the form's own scope
 * (without its `@`), else the slug alone.
 */
export function draftPackageName(monorepoScope: string, formScope: unknown, slug: string): string {
  /** Scope the name carries. */
  const scope = (monorepoScope || String(formScope ?? '')).trim().replace(/^@+/, '')
  /** Package folder name. */
  const base = slug || 'app'
  return scope === '' ? base : `@${scope}/${base}`
}

export default defineHelper({})
