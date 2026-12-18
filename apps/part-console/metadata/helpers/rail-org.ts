/** Pure helper building Org-level scoped rail sections. */
import { defineHelper } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { tConsole } from '../messages/console.ts'

/** One clickable scoped rail navigation row. */
export type IScopedNavItem = {
  readonly id: string
  readonly label: string
  readonly href: string
  readonly active: boolean
  /** Glyph name of the row, one of the `shadcn:icon` names. */
  readonly icon: string
  /** Count shown at the end of the row, such as the member count; empty for none. */
  readonly count: string
}

/** Input coordinates and counts for scoped rail computation. */
export type IRailScopeArgs = {
  readonly tenant: string
  readonly tenantName: string
  readonly workspace: string
  readonly wsTitle: string
  readonly project: string
  readonly projTitle: string
  readonly currentPath: string
  readonly isReadOnlyDemo: boolean
  readonly wsCount: number
  readonly projCount: number
  readonly memberCount: number
  readonly buildCount: number
  readonly locale: string
}

/**
 * Builds Org-level scoped rail model (`概览 / 成员 / 预设`, Org materials, Audit/Settings). Outside an
 * org path (`tPrefix` empty) it has no links, so it names no scope level either.
 */
export function buildOrgRail(a: IRailScopeArgs, tPrefix: string) {
  const { locale, currentPath, isReadOnlyDemo } = a
  const nav = (
    id: string,
    icon: string,
    label: string,
    sub: string,
    count = ''
  ): IScopedNavItem => ({
    id,
    label,
    href: `${tPrefix}${sub}`,
    active: currentPath === `${tPrefix}${sub}`,
    icon,
    count
  })
  const primaryNavItems =
    tPrefix === ''
      ? []
      : [
          nav('org-overview', 'dashboard', tConsole(locale, 'nav.overview'), ''),
          nav(
            'org-members',
            'users',
            tConsole(locale, 'nav.members'),
            '/members',
            String(a.memberCount)
          ),
          nav('org-presets', 'sliders', tConsole(locale, 'nav.presets'), '/presets')
        ]
  const footerNavItems =
    tPrefix === ''
      ? []
      : [
          nav('org-audit', 'audit', tConsole(locale, 'nav.audit'), '/audit'),
          ...(!isReadOnlyDemo
            ? [nav('org-settings', 'settings', tConsole(locale, 'nav.tenantSettings'), '/settings')]
            : [])
        ]
  return {
    scopeLevel: 'org' as const,
    upLinkLabel: '',
    upLinkHref: '',
    hasUpLink: false,
    scopeCardTitle: a.tenantName || a.tenant,
    scopeCardMeta: formatMessage(tConsole(locale, 'nav.orgCardMeta'), { count: a.wsCount }),
    primaryNavItems,
    secondarySectionTitle: tConsole(locale, 'nav.orgMaterials'),
    secondaryNavItems: [] as readonly IScopedNavItem[],
    footerSectionTitle: tConsole(locale, 'nav.manage'),
    footerNavItems
  }
}

export default defineHelper({})
