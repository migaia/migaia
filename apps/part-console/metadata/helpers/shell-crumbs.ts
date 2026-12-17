/** Pure helper for shell top-bar breadcrumbs. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuCrumb } from '@migaia/part-plugin-shadcn'
import { leafCrumb } from './shell-parse.ts'

/** Builds top-bar breadcrumbs from active tenant/workspace/project and current path. */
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
  /** Page of the tenant or workspace the path ends in (none on project pages). */
  const leaf = project === '' ? leafCrumb(currentPath, locale) : undefined
  if (tenant !== '') {
    crumbs.push({
      id: 'tenant',
      label: `${tenantName} ▾`,
      href: tPrefix,
      current: workspace === '' && project === '' && leaf === undefined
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
      label: `${wsTitle} ▾`,
      href: wsHref,
      current: project === '' && leaf === undefined
    })
    if (leaf !== undefined) crumbs.push({ id: leaf.id, label: leaf.label, current: true })
  }
  if (project !== '') {
    const pHref = `${tPrefix}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
    crumbs.push({
      id: 'project',
      label: `${projTitle} ▾`,
      href: pHref,
      current: true
    })
  }
  return crumbs
}

export default defineHelper({})
