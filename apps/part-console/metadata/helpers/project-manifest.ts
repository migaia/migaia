/** Pure live manifest + CSS preview builder for the Create Project wizard. */
import {
  defineHelper,
  deriveProjectPackageManifest,
  deriveThemeCssEntries
} from '@migaia/part-host'

/**
 * Computes the formatted `package.json` + entry CSS preview string for a project draft. An empty
 * package scope falls back to `fallbackScope` (the project's workspace), then `app`, as the service
 * does when it writes the starter files.
 */
export function buildProjectManifestPreview(
  fallbackScope: string,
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
  const rawScope = String(forms.newProjectScope ?? '')
    .trim()
    .replace(/^@+/, '')
  const pkgScope = rawScope !== '' ? rawScope : fallbackScope.trim() || 'app'
  const m = deriveProjectPackageManifest({
    packageName: `@${pkgScope}/${slug || 'app'}`,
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

export default defineHelper({})
