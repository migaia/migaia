/** Governance records of the catalog that apply to the open org, workspace and project. */
import { AssetKind, defineHelper, type IScopedAssetRecord } from '@migaia/part-host'

/** Open workspace and project; empty strings when none is open. */
export type IGovernancePlace = { readonly workspace?: string; readonly project?: string }

/** Governance records of the open place, by scope, and their `scope:kind:id` keys. */
export type IGovernanceOverrides = {
  readonly org: readonly IScopedAssetRecord[]
  readonly workspace: readonly IScopedAssetRecord[]
  readonly project: readonly IScopedAssetRecord[]
  /** `scope:kind:id` of every record above: the rows ship and delete may act on. */
  readonly keys: ReadonlySet<string>
}

/** Text field of `raw`, or `fallback` when absent or blank. */
function textOf(raw: Record<string, unknown>, field: string, fallback: string): string {
  /** Field value. */
  const value = raw[field]
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

/** Row record of one stored governance asset, or undefined when its kind or id is unusable. */
function recordOf(raw: Record<string, unknown>): IScopedAssetRecord | undefined {
  /** Asset kind, when it is a governed kind. */
  const kind =
    typeof raw.kind === 'string' && raw.kind in AssetKind ? (raw.kind as AssetKind) : undefined
  /** Asset id. */
  const id = textOf(raw, 'id', '')
  if (kind === undefined || id === '') return undefined
  /** Channel suffix of the version text. */
  const channel = textOf(raw, 'channel', '')
  return {
    id,
    kind,
    name: textOf(raw, 'name', id),
    version: `${textOf(raw, 'version', '—')}${channel === '' ? '' : ` (${channel})`}`,
    digest: textOf(raw, 'digest', `gov:${kind}:${id}`)
  }
}

/**
 * Splits stored governance assets by scope, keeping only those of the open place: every org asset,
 * workspace assets of the open workspace and project assets of the open project. An override saved
 * in another workspace or project is skipped, and platform assets are not listed here.
 */
export function collectGovernanceOverrides(
  governance: unknown,
  place: IGovernancePlace
): IGovernanceOverrides {
  /** Records per scope. */
  const org: IScopedAssetRecord[] = []
  const workspace: IScopedAssetRecord[] = []
  const project: IScopedAssetRecord[] = []
  /** Keys of the kept records. */
  const keys = new Set<string>()
  for (const raw of Array.isArray(governance) ? (governance as Record<string, unknown>[]) : []) {
    /** Row record. */
    const rec = recordOf(raw)
    // Presets have their own page; a preset stored as a material has no effect on projects.
    if (rec === undefined || rec.kind === 'preset') continue
    if (raw.scope === 'org') {
      org.push(rec)
    } else if (raw.scope === 'workspace' && raw.workspace === place.workspace) {
      workspace.push(rec)
    } else if (
      raw.scope === 'project' &&
      raw.workspace === place.workspace &&
      raw.project === place.project
    ) {
      project.push(rec)
    } else {
      continue
    }
    keys.add(`${String(raw.scope)}:${rec.kind}:${rec.id}`)
  }
  return { org, workspace, project, keys }
}

export default defineHelper({})
