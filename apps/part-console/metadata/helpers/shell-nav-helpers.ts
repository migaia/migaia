/** Pure navigation helper for governance domain accordion items. */
import { defineHelper, listAssetKindsByDomain, type AssetDomain } from '@migaia/part-host'
import { govKindLabel } from './gov-labels.ts'
import { tConsole } from '../messages/console.ts'

/** Builds governance domain accordion items for the left navigation rail. */
/** Where the governance rows link and which kind the materials page shows now. */
export type IDomainNavPlace = {
  /** Materials page of the open scope; empty outside an organization. */
  readonly governanceHref: string
  /** Presets page of the open scope, where the preset row leads. */
  readonly presetsHref: string
  /** Whether the materials page is the shown page. */
  readonly onGovernance: boolean
  /** Domain and kind filter of the materials page. */
  readonly domain: string
  readonly kind: string
}

/**
 * Builds governance domain accordion items for the left navigation rail: a group row per domain
 * with its glyph and open state, and, under the open one, a link row per asset kind that is current
 * while the materials page shows that kind.
 */
export function buildDomainNavItems(
  place: IDomainNavPlace,
  expandedDomain: string,
  locale: string
) {
  const out: {
    readonly id: string
    readonly domain: string
    readonly kind: string
    readonly label: string
    readonly icon: string
    readonly href: string
    readonly expanded: boolean
    readonly active: boolean
    readonly isParent: boolean
    readonly isChild: boolean
  }[] = []
  if (place.governanceHref === '') return out
  /** The four domains in rail order, fixed by the asset model. */
  const specs: readonly {
    readonly id: AssetDomain
    readonly label: string
    readonly icon: string
  }[] = [
    { id: 'theme-preset', label: tConsole(locale, 'gov.domainThemePreset'), icon: 'palette' },
    { id: 'state-logic', label: tConsole(locale, 'gov.domainStateLogic'), icon: 'logic' },
    { id: 'ui-layout', label: tConsole(locale, 'gov.domainUiLayout'), icon: 'layout' },
    { id: 'contract-i18n', label: tConsole(locale, 'gov.domainContractI18n'), icon: 'languages' }
  ]
  for (const d of specs) {
    const open = expandedDomain === d.id
    out.push({
      id: `domain:${d.id}`,
      domain: d.id,
      kind: 'all',
      label: d.label,
      icon: d.icon,
      href: '',
      expanded: open,
      active: false,
      isParent: true,
      isChild: false
    })
    if (!open) continue
    for (const k of listAssetKindsByDomain(d.id)) {
      out.push({
        id: `kind:${d.id}:${k}`,
        domain: d.id,
        kind: k,
        label: govKindLabel(locale, k),
        icon: '',
        href: k === 'preset' ? place.presetsHref : place.governanceHref,
        expanded: false,
        active: place.onGovernance && place.domain === d.id && place.kind === k,
        isParent: false,
        isChild: true
      })
    }
  }
  return out
}

export default defineHelper({})
