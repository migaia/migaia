/** Lists read from command answers: one field of an answer, or every page of a paged command. */
import { defineHelper } from '@migaia/part-host'
import { placeOf, placePath, type IPlaceParams } from './request-place.ts'
import { postCommand } from './request-send.ts'

/** Extracts an array field from a catalog command response, defaulting to `[]`. */
export function unwrapArrayField(raw: unknown, field: string): readonly unknown[] {
  if (Array.isArray(raw)) return raw
  /** Candidate response object. */
  const obj = raw as { readonly output?: Record<string, unknown> } & Record<string, unknown>
  /** Nested field inside `output` or top-level response. */
  const nested = obj?.output?.[field] ?? obj?.[field]
  return Array.isArray(nested) ? nested : []
}

/**
 * Reads every page of a paged project list command (`{ items, next }` answers), following `next`
 * until the service stops returning one; a failed page ends the list with what was read.
 */
export async function fetchAllPages(
  path: string,
  payload: Readonly<Record<string, unknown>>
): Promise<readonly unknown[]> {
  /** Items of all pages read so far. */
  const items: unknown[] = []
  /** Cursor of the next page, or `undefined` for the first. */
  let cursor: string | undefined
  do {
    /** One page answer. */
    const page = (await postCommand(
      path,
      cursor === undefined ? payload : { ...payload, cursor }
    )) as {
      readonly output?: { readonly items?: readonly unknown[]; readonly next?: string }
    }
    for (const item of page.output?.items ?? []) items.push(item)
    cursor =
      typeof page.output?.next === 'string' && page.output.next !== ''
        ? page.output.next
        : undefined
  } while (cursor !== undefined)
  return items
}

/** Items of a list command of the organization; empty without one. */
export async function listInTenant(
  params: IPlaceParams | undefined,
  command: string,
  payload: Readonly<Record<string, unknown>> = {}
): Promise<readonly unknown[]> {
  const { tenant } = placeOf(params)
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`${placePath(tenant)}/cmd/${command}`, payload),
    'items'
  )
}

/** Every page of a workspace command about the project; empty without one. */
export async function listOfProject(
  params: IPlaceParams | undefined,
  command: string
): Promise<readonly unknown[]> {
  const { tenant, workspace, project } = placeOf(params)
  if (tenant === '' || workspace === '' || project === '') return []
  return fetchAllPages(`${placePath(tenant, workspace)}/cmd/${command}`, { project })
}

export default defineHelper({})
