/** Workspace of the new-project wizard: the one whose page the wizard is opened on. */
import { defineHelper } from '@migaia/part-host'

/** Workspace id in a console path (`/t/:tenant/w/:workspace/…`), or empty. */
export function routeWorkspaceOf(path: unknown): string {
  /** Path segments. */
  const parts = String(path ?? '').split('/')
  return parts[1] === 't' && parts[3] === 'w' ? decodeURIComponent(parts[4] ?? '') : ''
}

export default defineHelper({})
