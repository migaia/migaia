/** Pure navigation helper for governance domain accordion items. */
import { defineHelper, listAssetKindsByDomain, type AssetDomain } from '@migaia/part-host'
import { govKindLabel } from './gov-labels.ts'
import { tConsole } from '../messages/console.ts'

/** Builds governance domain accordion items for the left navigation rail. */
export function buildDomainNavItems(tPrefix: string, expandedDomain: string, locale: string) {
  const out: {
    readonly id: string
    readonly domain: string
    readonly kind: string
    readonly label: string
    readonly isParent: boolean
    readonly isChild: boolean
  }[] = []
  if (tPrefix === '') return out
  const specs: readonly { readonly id: AssetDomain; readonly label: string }[] = [
    { id: 'theme-preset', label: tConsole(locale, 'gov.domainThemePreset') },
    { id: 'state-logic', label: tConsole(locale, 'gov.domainStateLogic') },
    { id: 'ui-layout', label: tConsole(locale, 'gov.domainUiLayout') },
    { id: 'contract-i18n', label: tConsole(locale, 'gov.domainContractI18n') }
  ]
  for (const d of specs) {
    const open = expandedDomain === d.id
    out.push({
      id: `domain:${d.id}`,
      domain: d.id,
      kind: 'all',
      label: `${open ? '▾' : '▸'} ${d.label}`,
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
        isParent: false,
        isChild: true
      })
    }
  }
  return out
}

export default defineHelper({})
