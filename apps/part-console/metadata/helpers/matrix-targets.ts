/** Pages the figures of the material inheritance matrix lead to. */
import { ASSET_KIND_DOMAIN, defineHelper, type AssetKind } from '@migaia/part-host'
import { scopePagePath } from './scope-paths.ts'

/** A page a figure of the matrix leads to, carrying the kind it opens filtered to. */
type IMatrixTarget = {
  readonly id: string
  readonly label: string
  readonly href: string
  readonly kindId: string
  readonly domain: string
}

/** Organization whose matrix is shown, with the places its figures lead to. */
export type IMatrixPlace = {
  readonly tenant: string
  readonly workspaces: readonly { readonly id: string; readonly title: string }[]
  readonly projects: readonly {
    readonly id: string
    readonly title: string
    readonly workspace: string
  }[]
}

/** Fields that lead the figures of `kindId` to the pages managing them. */
export function matrixTargets(place: IMatrixPlace, kindId: string) {
  /** Organization address. */
  const base = `/t/${encodeURIComponent(place.tenant)}`
  /** Navigation domain the materials page lists the kind under. */
  const domain = ASSET_KIND_DOMAIN[kindId as AssetKind] ?? 'theme-preset'
  const workspaceTargets: readonly IMatrixTarget[] = place.workspaces.map((ws) => ({
    id: ws.id,
    label: ws.title,
    href: scopePagePath(place.tenant, ws.id, 'governance'),
    kindId,
    domain
  }))
  const projectTargets: readonly IMatrixTarget[] = place.projects.map((p) => ({
    id: `${p.workspace}/${p.id}`,
    label: p.title,
    href: `${base}/w/${encodeURIComponent(p.workspace)}/p/${encodeURIComponent(p.id)}/materials`,
    kindId,
    domain
  }))
  return {
    kindId,
    domain,
    orgHref: place.tenant === '' ? '' : scopePagePath(place.tenant, '', 'governance'),
    workspaceTargets,
    hasWorkspaceTargets: workspaceTargets.length > 0,
    projectTargets,
    hasProjectTargets: projectTargets.length > 0
  }
}

export default defineHelper({})
