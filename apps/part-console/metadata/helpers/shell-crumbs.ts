/** Pure helper for shell top-bar breadcrumbs. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuCrumb } from '@migaia/part-plugin-shadcn'
import { leafCrumb } from './shell-parse.ts'

/**
 * Builds the top bar trail from the active tenant, workspace and project. Pages listed in the top
 * navigation are marked there, so the trail ends in a page only where the navigation has none.
 */
export function buildShellCrumbs(
  tenant: string,
  tenantName: string,
  tPrefix: string,
  workspace: string,
  project: string,
  currentPath: string,
  wsTitle: string,
  projTitle: string,
  locale: string
): readonly ITianshuCrumb[] {
  const crumbs: ITianshuCrumb[] = []
  /** Page the path ends in that the top navigation does not list. */
  const leaf = project === '' ? leafCrumb(currentPath, locale) : undefined
  if (tenant !== '') {
    crumbs.push({
      id: 'tenant',
      label: tenantName,
      href: tPrefix,
      current: currentPath === tPrefix
    })
  }
  if (leaf !== undefined && workspace === '') {
    crumbs.push({ id: leaf.id, label: leaf.label, current: true })
    return crumbs
  }
  if (workspace !== '') {
    const wsHref = `${tPrefix}/w/${encodeURIComponent(workspace)}`
    crumbs.push({
      id: 'workspace',
      label: wsTitle,
      href: wsHref,
      current: currentPath === wsHref
    })
    if (leaf !== undefined) crumbs.push({ id: leaf.id, label: leaf.label, current: true })
  }
  if (project !== '') {
    const pHref = `${tPrefix}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
    crumbs.push({
      id: 'project',
      label: projTitle,
      href: pHref,
      current: currentPath === pHref
    })
  }
  return crumbs
}

export default defineHelper({})
