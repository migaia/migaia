/** Pure helpers for Project Home tabs and local link-folder preview. */
import { defineHelper } from '@migaia/part-host'
import { navigateTo } from './nav.ts'
import { parseMe } from './shell-parse.ts'
import { tConsole } from '../messages/console.ts'

/** Builds project sub-navigation tabs with declarative `onClick` SPA routing. */
export function buildProjectTabs(
  tenant: string,
  workspace: string,
  project: string,
  currentPath: string,
  locale: string
) {
  if (tenant === '' || workspace === '' || project === '') return []
  const base = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
  const defs = [
    { id: 'map', label: tConsole(locale, 'nav.projectMap'), href: base },
    { id: 'history', label: tConsole(locale, 'nav.history'), href: `${base}/history` },
    { id: 'builds', label: tConsole(locale, 'nav.builds'), href: `${base}/builds` },
    { id: 'data', label: tConsole(locale, 'nav.data'), href: `${base}/data` },
    { id: 'assets', label: tConsole(locale, 'nav.assets'), href: `${base}/assets` },
    { id: 'materials', label: tConsole(locale, 'nav.materials'), href: `${base}/materials` }
  ]
  return defs.map((d) => ({
    ...d,
    active: currentPath === d.href,
    onClick: () => navigateTo(d.href)
  }))
}

/** Computes the local `partom link` CLI command and readable `config.ts` / `config.json` preview. */
export function buildLinkPreview(
  tenant: string,
  workspace: string,
  project: string,
  session: Record<string, unknown>,
  ui: Record<string, unknown>,
  catalogMe?: unknown
): { readonly linkCommandText: string; readonly linkConfigPreview: string } {
  const dir = String(ui.linkLocalDir || '.')
  const meta = String(ui.linkLocalMetaDir || './metadata')
  const fmt: 'ts' | 'json' = ui.linkLocalFormat === 'json' ? 'json' : 'ts'
  const minted = String(ui.linkCommandText ?? '').trim()
  const linkCommandText =
    minted !== ''
      ? minted
      : `partom link --org ${tenant || '<org>'} --workspace ${workspace || '<workspace>'} --project ${project || '<project>'} --dir ${dir} --metadata ${meta} --format ${fmt}`
  const me = parseMe(catalogMe)
  const userId = String(session.userId || me.userId || 'local')
  const email = String(session.email || me.userEmail || '')
  const configBody = JSON.stringify(
    {
      version: 1,
      org: { id: tenant || '<org>', catalogUrl: 'http://127.0.0.1:5173' },
      workspace: { id: workspace || '<workspace>' },
      user: { id: userId, email },
      link: {
        daemonPort: 5179,
        projects: {
          [project || '<project>']: { projectId: project || '<project>', dir, metadataDir: meta }
        }
      }
    },
    null,
    2
  )
  const linkConfigPreview = fmt === 'ts' ? `export default ${configBody} as const` : configBody
  return { linkCommandText, linkConfigPreview }
}

export default defineHelper({})
