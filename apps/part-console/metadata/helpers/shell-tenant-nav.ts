/** Pure helper for tenant-level navigation items in the left rail. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuRailNavItem } from '@migaia/part-plugin-shadcn'
import { navigateTo } from './nav.ts'
import { tConsole } from '../messages/console.ts'

/** Builds tenant-level navigation items for the left rail. */
export function buildTenantPages(
  tPrefix: string,
  currentPath: string,
  isReadOnlyDemo: boolean,
  locale: string
): readonly ITianshuRailNavItem[] {
  if (tPrefix === '') return []
  const specs: readonly {
    readonly id: string
    readonly label: string
    readonly iconName: 'users' | 'layers' | 'log' | 'gear'
    readonly sub: string
  }[] = [
    { id: 'members', label: tConsole(locale, 'nav.members'), iconName: 'users', sub: '/members' },
    { id: 'presets', label: tConsole(locale, 'nav.presets'), iconName: 'layers', sub: '/presets' },
    { id: 'audit', label: tConsole(locale, 'nav.audit'), iconName: 'log', sub: '/audit' },
    ...(!isReadOnlyDemo
      ? [
          {
            id: 'tenant-settings',
            label: tConsole(locale, 'nav.tenantSettings'),
            iconName: 'gear' as const,
            sub: '/settings'
          }
        ]
      : [])
  ]
  return specs.map((n) => ({
    id: n.id,
    label: n.label,
    iconName: n.iconName,
    href: `${tPrefix}${n.sub}`,
    active: currentPath === `${tPrefix}${n.sub}`,
    onClick: () => navigateTo(`${tPrefix}${n.sub}`)
  }))
}

export default defineHelper({})
