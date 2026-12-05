/**
 * Slot catalog for tree edits: which named slots a page node accepts. A part node accepts its
 * part's declared `slots`; a fragment instance accepts the slot keys of its fragment. Edits that
 * place a node into a slot need the scanned project for this answer; every other edit runs without
 * scanning.
 */
import { DATA_EDIT_COMMANDS } from './edit-data.ts'
import { resolveFragmentUnit } from './fragments.ts'
import type { IMutablePageNode } from './edit-tree.ts'
import { resolvePartId, scanProject, type IProject } from './scan.ts'

/** Optional context of one `executeEditCommand` call. */
export type IEditCommandOptions = {
  /**
   * Scanned project; required by edits that place a node into a slot (`slot` in the payload) and by
   * the data generators, which read unit types.
   */
  readonly project?: IProject
}

/**
 * Slot names `node` accepts in `project`, or `undefined` when its part or fragment is unknown or
 * ambiguous.
 */
export function slotNamesOf(
  project: IProject,
  node: IMutablePageNode
): readonly string[] | undefined {
  if (typeof node.fragment === 'string' && node.fragment.length > 0) {
    /** Fragment the node instantiates. */
    const fragment = resolveFragmentUnit(project, node.fragment)
    return fragment === undefined ? undefined : Object.keys(fragment.definition.slots ?? {})
  }
  /** Part the node renders. */
  const resolved = resolvePartId(project, node.part)
  if (resolved.status !== 'found' || resolved.unit.config.kind !== 'part') return undefined
  return resolved.unit.config.slots ?? []
}

/** True when an edit payload places a node into a slot, directly or through a batch move. */
function usesSlot(payload: Readonly<Record<string, unknown>>): boolean {
  return typeof payload.slot === 'string' && payload.slot.length > 0
}

/**
 * Builds the options `executeEditCommand` needs for `command` with `payload`: the scanned project
 * when the edit places a node into a slot or is a data generator, nothing otherwise, so plain edits
 * never pay for a scan.
 */
export async function editOptionsFor(
  projectRoot: string,
  command: string,
  payload: Readonly<Record<string, unknown>>
): Promise<IEditCommandOptions> {
  return usesSlot(payload) || command in DATA_EDIT_COMMANDS
    ? { project: await scanProject(projectRoot) }
    : {}
}
