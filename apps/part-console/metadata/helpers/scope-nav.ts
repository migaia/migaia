/** Pages of the open scope (organization, workspace or project) listed in the top bar. */
import { defineHelper } from '@migaia/part-host'
import { scopePagePath } from './scope-paths.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** One link of the top bar navigation. */
export type IScopeNavItem = {
  readonly id: string
  readonly label: string
  readonly href: string
  /** Whether the link's page is the one shown. */
  readonly active: boolean
  /** Count shown after the label, such as the member count; empty for none. */
  readonly count: string
}

/** Open scope and the figures its links show. */
export type IScopeNavPlace = {
  /** Open organization, workspace and project ids; empty when none is open. */
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly currentPath: string
  /** Whether the reader may not change the organization, which hides its settings. */
  readonly readOnly: boolean
  readonly locale: string
  readonly projectCount: number
  readonly memberCount: number
  readonly buildCount: number
}

/** Page of a scope: id, message of its name, path below the scope, and count. */
type IPageSpec = readonly [id: string, label: IConsoleMessageKey, sub: string, count?: string]

/** Pages of an organization. */
function orgPages(place: IScopeNavPlace): readonly IPageSpec[] {
  return [
    ['overview', 'nav.overview', ''],
    ['members', 'nav.members', '/members', String(place.memberCount)],
    ['presets', 'nav.presets', '/presets'],
    ['governance', 'nav.materials', '/governance'],
    ['audit', 'nav.audit', '/audit'],
    ...(place.readOnly ? [] : [['settings', 'nav.tenantSettings', '/settings'] as const])
  ]
}

/** Pages of a workspace. Members, audit and settings belong to its organization. */
function workspacePages(place: IScopeNavPlace): readonly IPageSpec[] {
  return [
    ['projects', 'nav.projects', '', String(place.projectCount)],
    ['presets', 'nav.presets', '/presets'],
    ['governance', 'nav.materials', '/governance']
  ]
}

/** Pages of a project. */
function projectPages(place: IScopeNavPlace): readonly IPageSpec[] {
  return [
    ['map', 'nav.projectMap', ''],
    ['materials', 'nav.materials', '/materials'],
    ['data', 'nav.data', '/data'],
    ['assets', 'nav.assets', '/assets'],
    ['builds', 'nav.builds', '/builds', String(place.buildCount)],
    ['history', 'nav.history', '/history']
  ]
}

/** Top bar links of the innermost open scope; none outside an organization. */
export function buildScopeNav(place: IScopeNavPlace): readonly IScopeNavItem[] {
  const { tenant, workspace, project } = place
  if (tenant === '') return []
  /** Address of the innermost open scope. */
  let base = `/t/${encodeURIComponent(tenant)}`
  let specs = orgPages(place)
  if (workspace !== '') {
    base = `${base}/w/${encodeURIComponent(workspace)}`
    specs = workspacePages(place)
    if (project !== '') {
      base = `${base}/p/${encodeURIComponent(project)}`
      specs = projectPages(place)
    }
  }
  return specs.map(([id, label, sub, count = '']) => ({
    id,
    label: tConsole(place.locale, label),
    href: `${base}${sub}`,
    active: place.currentPath === `${base}${sub}`,
    count
  }))
}

/**
 * Address of the materials page when it is the page shown, else empty. It is the only page with a
 * second navigation level, so it alone has a sidebar.
 */
export function shownMaterialsPath(
  place: Pick<IScopeNavPlace, 'tenant' | 'workspace' | 'project' | 'currentPath'>
): string {
  if (place.tenant === '' || place.project !== '') return ''
  /** Materials page of the open scope. */
  const path = scopePagePath(place.tenant, place.workspace, 'governance')
  return place.currentPath === path ? path : ''
}

export default defineHelper({})
