/** Pure helper building Workspace-level scoped rail sections. */
import { defineHelper } from '@migaia/part-host'
import type { IRailScopeArgs, IScopedNavItem } from './rail-org.ts'
import { formatMessage } from '@migaia/part-runtime'
import { tConsole } from '../messages/console.ts'

/**
 * Builds Workspace-level scoped rail model (`← <org>`, workspace card, Projects/Members, WS
 * materials, Audit/Settings).
 */
export function buildWsRail(a: IRailScopeArgs, tPrefix: string, wPrefix: string) {
  const { locale, currentPath, isReadOnlyDemo } = a
  const primaryNavItems: readonly IScopedNavItem[] = [
    {
      id: 'ws-projects',
      label: tConsole(locale, 'nav.projects'),
      href: wPrefix,
      active: currentPath === wPrefix,
      icon: 'projects',
      count: String(a.projCount)
    },
    {
      id: 'ws-presets',
      label: tConsole(locale, 'nav.presets'),
      href: `${wPrefix}/presets`,
      active: currentPath === `${wPrefix}/presets`,
      icon: 'sliders',
      count: ''
    },
    {
      id: 'ws-members',
      label: tConsole(locale, 'nav.members'),
      href: `${tPrefix}/members`,
      active: currentPath === `${tPrefix}/members`,
      icon: 'users',
      count: ''
    }
  ]
  const footerNavItems: readonly IScopedNavItem[] = [
    {
      id: 'ws-audit',
      label: tConsole(locale, 'nav.audit'),
      href: `${tPrefix}/audit`,
      active: currentPath === `${tPrefix}/audit`,
      icon: 'audit',
      count: ''
    },
    ...(!isReadOnlyDemo
      ? [
          {
            id: 'ws-settings',
            label: tConsole(locale, 'nav.tenantSettings'),
            href: `${tPrefix}/settings`,
            active: currentPath === `${tPrefix}/settings`,
            icon: 'settings',
            count: ''
          }
        ]
      : [])
  ]
  return {
    scopeLevel: 'workspace' as const,
    upLinkLabel: a.tenantName || a.tenant,
    upLinkHref: tPrefix,
    hasUpLink: true,
    scopeCardTitle: a.wsTitle || a.workspace,
    scopeCardMeta: formatMessage(tConsole(locale, 'nav.wsCardMeta'), { count: a.projCount }),
    primaryNavItems,
    secondarySectionTitle: tConsole(locale, 'nav.wsMaterials'),
    secondaryNavItems: [] as readonly IScopedNavItem[],
    footerSectionTitle: tConsole(locale, 'nav.manage'),
    footerNavItems
  }
}

export default defineHelper({})
