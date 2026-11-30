/** Pure dispatcher computing per-level scoped rail navigation (Org -> Workspace -> Project). */
import { defineHelper } from '@migaia/part-host'
import { buildOrgRail, type IRailScopeArgs, type IScopedNavItem } from './rail-org.ts'
import { buildWsRail } from './rail-ws.ts'
import { tConsole } from '../messages/console.ts'

/**
 * Computes scoped rail metadata, up-link, and primary/secondary/footer nav groups for the active
 * level.
 */
export function buildScopedRail(a: IRailScopeArgs) {
  const tPrefix = a.tenant !== '' ? `/t/${encodeURIComponent(a.tenant)}` : ''
  const wPrefix = a.workspace !== '' ? `${tPrefix}/w/${encodeURIComponent(a.workspace)}` : ''
  const pPrefix = a.project !== '' ? `${wPrefix}/p/${encodeURIComponent(a.project)}` : ''
  if (a.project === '' || pPrefix === '') {
    return a.workspace !== '' && wPrefix !== ''
      ? buildWsRail(a, tPrefix, wPrefix)
      : buildOrgRail(a, tPrefix)
  }
  const { locale, currentPath } = a
  const primaryNavItems: readonly IScopedNavItem[] = [
    {
      id: 'proj-map',
      label: tConsole(locale, 'nav.projectMap'),
      href: pPrefix,
      active: currentPath === pPrefix
    },
    {
      id: 'proj-mat',
      label: tConsole(locale, 'nav.projMaterials'),
      href: `${pPrefix}/materials`,
      active: currentPath === `${pPrefix}/materials`
    },
    {
      id: 'proj-data',
      label: tConsole(locale, 'nav.data'),
      href: `${pPrefix}/data`,
      active: currentPath === `${pPrefix}/data`
    },
    {
      id: 'proj-int',
      label: tConsole(locale, 'nav.integrations'),
      href: `${pPrefix}/materials`,
      active: false
    },
    {
      id: 'proj-assets',
      label: tConsole(locale, 'nav.assets'),
      href: `${pPrefix}/assets`,
      active: currentPath === `${pPrefix}/assets`
    }
  ]
  const secondaryNavItems: readonly IScopedNavItem[] = [
    {
      id: 'proj-builds',
      label: `${tConsole(locale, 'nav.builds')} (${a.buildCount})`,
      href: `${pPrefix}/builds`,
      active: currentPath === `${pPrefix}/builds`
    },
    {
      id: 'proj-history',
      label: tConsole(locale, 'nav.history'),
      href: `${pPrefix}/history`,
      active: currentPath === `${pPrefix}/history`
    }
  ]
  return {
    scopeLevel: 'project' as const,
    scopeLevelLabel: tConsole(locale, 'nav.scopeProject'),
    upLinkLabel: `← ${a.wsTitle || a.workspace}`,
    upLinkHref: wPrefix,
    hasUpLink: true,
    scopeCardTitle: a.projTitle || a.project,
    scopeCardMeta: `${a.workspace}/${a.project}`,
    primaryNavItems,
    secondarySectionTitle: tConsole(locale, 'nav.delivery'),
    secondaryNavItems,
    footerSectionTitle: '',
    footerNavItems: [] as readonly IScopedNavItem[]
  }
}

export default defineHelper({})
