/**
 * Changes sent to the service. A change may touch anything, so every read tagged `service-data` in
 * the other resources loads again after it.
 */
import { defineResource } from '@migaia/part-host'
import { placePath } from '../helpers/request-place.ts'
import { postCommand } from '../helpers/request-send.ts'

/** Executes any catalog mutation command through `/api`. */
export function runCatalogMutation(args: {
  readonly path: string
  readonly payload: Readonly<Record<string, unknown>>
}): Promise<unknown> {
  return postCommand(args.path, args.payload)
}

/** Ends the active session (`auth.logout`) without invalidating authenticated tenant reads. */
export function runCatalogLogout(): Promise<unknown> {
  return postCommand('/api/cmd/auth.logout', {})
}

/**
 * Reads the project's current draft version (`draft.get`), which versioned draft commands must
 * name; a failed read answers the command envelope instead of `{ version }`.
 */
export async function fetchDraftVersion(params: {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
}): Promise<unknown> {
  /** Command answer. */
  const res = (await postCommand(`${placePath(params.tenant, params.workspace)}/cmd/draft.get`, {
    project: params.project
  })) as {
    readonly ok?: boolean
    readonly output?: { readonly draft?: { readonly version?: number } }
  }
  /** Draft version, when the read succeeded. */
  const version = res.output?.draft?.version
  return res.ok === true && typeof version === 'number' ? { version } : res
}

export default defineResource({
  operations: {
    mutate: 'runCatalogMutation',
    draftVersion: 'fetchDraftVersion',
    logout: 'runCatalogLogout'
  },
  io: {
    mutate: { input: 'catalog-mutation-input', output: 'catalog-mutation-result' },
    draftVersion: { input: 'catalog-scope-query', output: 'catalog-draft-version-result' },
    logout: { input: 'catalog-scope-query', output: 'catalog-mutation-result' }
  },
  invalidatesTags: { mutate: ['service-data'] }
})
