import { defineResource } from '@migaia/part-host'

/** Sends a JSON request to the editor's same-origin `/api` endpoint. */
async function callEditorApi(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown
): Promise<unknown> {
  /** Fetch init avoiding `body` on GET requests. */
  const init: RequestInit =
    method === 'GET' || body === undefined
      ? { method }
      : {
          method,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body)
        }
  /** Fetch response from the 5174 editor server. */
  const res = await fetch(path, init)
  return res.json()
}

/** Reads the active editor session (`GET /api/session`). */
export function fetchStudioSession(): Promise<unknown> {
  return callEditorApi('/api/session', 'GET')
}

/** Loads the current project page outline & source tree. */
export function fetchStudioTree(params?: {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}): Promise<unknown> {
  /** Encoded tenant slug. */
  const t = encodeURIComponent(params?.tenant ?? 'acme')
  /** Encoded workspace slug. */
  const w = encodeURIComponent(params?.workspace ?? 'main')
  /** Encoded project slug. */
  const p = encodeURIComponent(params?.project ?? 'demo-app')
  return callEditorApi(`/api/t/${t}/w/${w}/p/${p}/tree`, 'GET')
}

/** Lists materials available to the Studio palette. */
export function fetchStudioMaterials(): Promise<unknown> {
  return callEditorApi('/api/cmd/material.list', 'POST', {})
}

/** Persists a draft metadata update or publish command. */
export function mutateStudio(args: {
  readonly path: string
  readonly payload: Readonly<Record<string, unknown>>
}): Promise<unknown> {
  return callEditorApi(args.path, 'POST', args.payload)
}

export default defineResource({
  operations: {
    session: 'fetchStudioSession',
    tree: 'fetchStudioTree',
    materials: 'fetchStudioMaterials',
    mutate: 'mutateStudio'
  },
  reads: ['session', 'tree', 'materials'],
  queries: {
    workspace: ['session', 'tree', 'materials']
  },
  invalidates: {
    mutate: ['tree', 'materials']
  },
  transport: 'fetch'
})
