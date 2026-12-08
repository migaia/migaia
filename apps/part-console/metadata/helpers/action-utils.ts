/** Shared pure helpers for console effects (store field writes, route coordinates, scripts, semver). */
import { defineHelper } from '@migaia/part-host'

/** Generic mutable store handle compatible with built-in and generated store adapters. */
export type IMutableStore = {
  get(): Record<string, unknown>
  set?(next: Record<string, unknown>): void
  update?(fn: (cur: Record<string, unknown>) => Record<string, unknown>): void
  setField(key: string, value: unknown): void
}

/** Writes one field on `store` regardless of whether it exposes `setField`, `update`, or `set`. */
export function writeField(store: IMutableStore, key: string, value: unknown): void {
  if (typeof store.setField === 'function') store.setField(key, value)
  else if (typeof store.update === 'function') store.update((cur) => ({ ...cur, [key]: value }))
  else if (typeof store.set === 'function') store.set({ ...store.get(), [key]: value })
}

/** Records a failure message in `session.errorMessage` and clears `session.statusMessage`. */
export function failAction(sessionStore: IMutableStore, message: string): void {
  writeField(sessionStore, 'statusMessage', '')
  writeField(sessionStore, 'errorMessage', message)
}

/** Records a success message in `session.statusMessage` and clears `session.errorMessage`. */
export function succeedAction(sessionStore: IMutableStore, message: string): void {
  writeField(sessionStore, 'errorMessage', '')
  writeField(sessionStore, 'statusMessage', message)
}

/** Focuses an input element by `data-field-id` when running in a browser. */
export function focusFieldById(fieldId: string): void {
  if (typeof globalThis.document !== 'object') return
  globalThis.document.querySelector<HTMLElement>(`[data-field-id="${fieldId}"]`)?.focus()
}

/** Extracts `/t/:tenant/w/:workspace/p/:project` coordinates from `window.location.pathname`. */
export function routeCoordsFromLocation(): {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
} {
  const pathname = typeof globalThis.location === 'object' ? globalThis.location.pathname : ''
  const match = /^\/t\/([^/]+)(?:\/w\/([^/]+)(?:\/p\/([^/]+))?)?/.exec(pathname)
  if (match === null) return {}
  return {
    ...(match[1] ? { tenant: decodeURIComponent(match[1]) } : {}),
    ...(match[2] ? { workspace: decodeURIComponent(match[2]) } : {}),
    ...(match[3] ? { project: decodeURIComponent(match[3]) } : {})
  }
}

/** Project coordinates of the open page: the URL first, then the active session ids. */
export function projectCoords(session: Record<string, unknown>): {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
} {
  /** Coordinates in the URL. */
  const coords = routeCoordsFromLocation()
  return {
    tenant: String(coords.tenant || session.activeTenant || ''),
    workspace: String(coords.workspace || session.activeWorkspace || ''),
    project: String(coords.project || session.activeProject || '')
  }
}

/** Relay path of workspace-scoped command `name`; project commands carry `project` in their input. */
export function workspaceCommandPath(
  coords: { readonly tenant: string; readonly workspace: string },
  name: string
): string {
  return `/api/t/${encodeURIComponent(coords.tenant)}/w/${encodeURIComponent(coords.workspace)}/cmd/${name}`
}

/** Parses optional `name=command` lines into a scripts map. */
export function parseCustomScripts(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    const eq = trimmed.indexOf('=')
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim()
      const v = trimmed.slice(eq + 1).trim()
      if (k !== '' && v !== '') out[k] = v
    }
  }
  return out
}

/** Increments a semver string by `patch`, `minor`, or `major`. */
export function bumpSemver(version: string, bump: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim())
  const maj = m ? Number(m[1]) : 0
  const min = m ? Number(m[2]) : 1
  const pat = m ? Number(m[3]) : 0
  if (bump === 'major') return `${maj + 1}.0.0`
  if (bump === 'minor') return `${maj}.${min + 1}.0`
  return `${maj}.${min}.${pat + 1}`
}

export default defineHelper({})
