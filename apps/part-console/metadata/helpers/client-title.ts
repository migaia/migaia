/** Route-coordinate and localized `document.title` resolver backed by `@migaia/part-plugin-router`. */
import { defineHelper } from '@migaia/part-host'
import {
  getRegisteredRoutes,
  resolveRouteDocumentTitle,
  resolveRouteMatch,
  type IMatchedRouteInfo
} from '@migaia/part-plugin-router/runtime'
import { tConsole } from '../messages/console.ts'

/** Extracts tenant/workspace/project route coordinates from `pathname`. */
export function parseConsoleRoute(pathname: string) {
  const routes = getRegisteredRoutes()
  if (routes.length > 0) {
    const { params } = resolveRouteMatch(routes, pathname)
    if (
      params.tenant !== undefined ||
      params.workspace !== undefined ||
      params.project !== undefined
    ) {
      return {
        tenant: params.tenant ?? '',
        workspace: params.workspace ?? '',
        project: params.project ?? ''
      }
    }
  }
  const match = /^\/t\/([^/]+)(?:\/w\/([^/]+)(?:\/p\/([^/]+))?)?/.exec(pathname)
  return {
    tenant: match?.[1] ? decodeURIComponent(match[1]) : '',
    workspace: match?.[2] ? decodeURIComponent(match[2]) : '',
    project: match?.[3] ? decodeURIComponent(match[3]) : ''
  }
}

/** Looks up a trimmed display name/title by `id` inside a catalog record array. */
function findCatalogLabel(list: unknown, id: string, field: 'title' | 'name'): string | undefined {
  if (!Array.isArray(list)) return undefined
  const found = (list as readonly Record<string, unknown>[]).find((item) => item.id === id)
  const value = found?.[field]
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

/** Resolves dynamic org/workspace/project entity titles for overview routes only. */
function resolveEntitySubject(
  match: IMatchedRouteInfo,
  catalog: Record<string, unknown>,
  locale: 'zh' | 'en'
): string | undefined {
  const routeId = match.route?.id
  if (routeId === 'workspaces-projects' && match.params.project) {
    return findCatalogLabel(catalog.projects, match.params.project, 'title') ?? match.params.project
  }
  if (routeId === 'workspace' && match.params.workspace) {
    return (
      findCatalogLabel(catalog.workspaces, match.params.workspace, 'title') ??
      match.params.workspace
    )
  }
  if (routeId === 'tenants' && match.params.tenant) {
    const me = catalog.me as
      | ({ readonly output?: Record<string, unknown> } & Record<string, unknown>)
      | undefined
    const tenants = me?.output?.tenants ?? me?.tenants
    return (
      findCatalogLabel(tenants, match.params.tenant, 'name') ?? tConsole(locale, 'nav.scopeOrg')
    )
  }
  return undefined
}

/** Resolves a localized `document.title` from registered route metadata and active catalog state. */
export function resolveConsoleDocumentTitle(
  pathname: string,
  catalog: Record<string, unknown>,
  locale: 'zh' | 'en'
): string {
  const isNotFoundDom =
    typeof globalThis.document === 'object' &&
    globalThis.document.querySelector('[data-testid="console-not-found"]') !== null
  return resolveRouteDocumentTitle(getRegisteredRoutes(), pathname, {
    brand: tConsole(locale, 'app.brand'),
    notFoundTitle: tConsole(locale, 'notFound.title'),
    isNotFound: isNotFoundDom,
    resolveSubject: (match) => resolveEntitySubject(match, catalog, locale)
  })
}

export default defineHelper({})
