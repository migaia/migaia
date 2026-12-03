/**
 * Studio library-aware component palette (`panels/palette.ts`): Groups parts into the 4 canonical
 * scopes (`project`, `workspace`, `tenant`, `platform`), marks library parts read-only with
 * library-open links, diffs available library upgrades, and applies `part.libs.lock.json` upgrades
 * with `EditHistory` undo/redo support.
 */
import { resolvePartDisplayInfo, type IUnit } from '@migaia/part-host'
import { createStudioError, PartStudioErrorCode } from '../error-code.ts'
import { EditHistory } from '../history.ts'
import { studioErrorText } from '../text.ts'

/** Fixed compile-time palette scope tiers ordered from most local to platform-wide. */
export const PALETTE_SCOPES = ['project', 'workspace', 'tenant', 'platform'] as const

/** Palette grouping scope tier. */
export type IPaletteScope = (typeof PALETTE_SCOPES)[number]

/** One part entry rendered in the Studio component palette. */
export type IPaletteItem = {
  readonly id: string
  readonly localId: string
  readonly label?: string
  readonly hasTitle?: boolean
  readonly scope: IPaletteScope
  readonly source?: string
  readonly version?: string
  readonly path: string
  readonly readOnly: boolean
  readonly openInLibrary?: string
}

/** Grouped palette sections covering all 4 scopes. */
export type IPaletteGroups = {
  readonly project: readonly IPaletteItem[]
  readonly workspace: readonly IPaletteItem[]
  readonly tenant: readonly IPaletteItem[]
  readonly platform: readonly IPaletteItem[]
}

/** One library lock entry recorded in `part.libs.lock.json`. */
export type ILibraryLockEntry = {
  readonly id: string
  readonly scope: 'workspace' | 'tenant' | 'platform'
  readonly rev: string
  readonly parts?: readonly string[]
}

/** Serializable `part.libs.lock.json` document structure. */
export type ILibraryLockFile = {
  readonly libraries: Readonly<Record<string, ILibraryLockEntry>>
}

/** Diff describing an available upgrade for one referenced library. */
export type ILibraryUpgradeDiff = {
  readonly libraryId: string
  readonly currentRev: string
  readonly nextRev: string
  readonly addedParts: readonly string[]
  readonly removedParts: readonly string[]
  readonly changed: boolean
}

/** Infers the 4-tier palette scope for one scanned part unit. */
function resolvePaletteScope(
  unit: IUnit,
  libraryScopes?: Readonly<Record<string, 'workspace' | 'tenant' | 'platform'>>
): IPaletteScope {
  if (unit.origin === 'project') return 'project'
  if (unit.origin === 'library') {
    const explicit = unit.source !== undefined ? libraryScopes?.[unit.source] : undefined
    return explicit ?? 'workspace'
  }
  return 'platform'
}

/** Groups part units into the 4 canonical palette scopes in a single O(N) pass. */
export function buildPaletteGroups(
  units: readonly IUnit[],
  libraryScopes?: Readonly<Record<string, 'workspace' | 'tenant' | 'platform'>>,
  locale: 'en' | 'zh' = 'en'
): IPaletteGroups {
  /** Buckets populated in one linear scan. */
  const buckets: Record<IPaletteScope, IPaletteItem[]> = {
    project: [],
    workspace: [],
    tenant: [],
    platform: []
  }
  for (const unit of units) {
    if (unit.kind !== 'part') continue
    const scope = resolvePaletteScope(unit, libraryScopes)
    const readOnly = scope !== 'project'
    const display = resolvePartDisplayInfo(
      {
        id: unit.id,
        config: unit.config as Parameters<typeof resolvePartDisplayInfo>[0]['config']
      },
      locale
    )
    buckets[scope].push({
      id: unit.id,
      localId: unit.localId,
      ...(display.hasTitle ? { label: display.label, hasTitle: true } : { hasTitle: false }),
      scope,
      source: unit.source,
      version: unit.version,
      path: unit.path,
      readOnly,
      ...(readOnly && unit.source !== undefined ? { openInLibrary: unit.source } : {})
    })
  }
  return buckets
}

/** Computes an O(N) diff between the locked library revision and an incoming newer revision. */
export function diffLibraryUpgrade(
  current: ILibraryLockEntry,
  available: { readonly rev: string; readonly parts: readonly string[] }
): ILibraryUpgradeDiff {
  /** Parts currently present in the locked revision. */
  const currentSet = new Set(current.parts ?? [])
  /** Parts exposed by the incoming revision. */
  const nextSet = new Set(available.parts)
  /** Newly added parts in the upgrade. */
  const addedParts: string[] = []
  /** Parts removed in the upgrade. */
  const removedParts: string[] = []
  for (const id of nextSet) {
    if (!currentSet.has(id)) addedParts.push(id)
  }
  for (const id of currentSet) {
    if (!nextSet.has(id)) removedParts.push(id)
  }
  return {
    libraryId: current.id,
    currentRev: current.rev,
    nextRev: available.rev,
    addedParts,
    removedParts,
    changed: current.rev !== available.rev || addedParts.length > 0 || removedParts.length > 0
  }
}

/** Applies a confirmed library upgrade to a lock document immutably. */
export function applyLibraryUpgrade(
  lock: ILibraryLockFile,
  libraryId: string,
  nextRev: string,
  nextParts?: readonly string[]
): ILibraryLockFile {
  /** Existing lock entry for `libraryId`. */
  const existing = lock.libraries[libraryId]
  if (existing === undefined) {
    throw createStudioError(
      PartStudioErrorCode.addressUnknown,
      studioErrorText.addressUnknown(libraryId),
      undefined,
      { libraryId }
    )
  }
  return {
    libraries: {
      ...lock.libraries,
      [libraryId]: {
        ...existing,
        rev: nextRev,
        ...(nextParts !== undefined ? { parts: [...nextParts] } : {})
      }
    }
  }
}

/** Stateful controller for `part.libs.lock.json` upgrades with `EditHistory` undo/redo. */
export class LibraryLockController {
  /** Current lock document state. */
  #lock: ILibraryLockFile
  /** Undo/redo stack recording lock upgrades. */
  readonly #history: EditHistory<ILibraryLockFile>

  /** Initializes the controller from an existing lock snapshot. */
  constructor(initial: ILibraryLockFile, capacity = 50) {
    this.#lock = structuredClone(initial)
    this.#history = new EditHistory<ILibraryLockFile>(capacity)
  }

  /** Returns the active lock snapshot. */
  getLock(): ILibraryLockFile {
    return this.#lock
  }

  /** Confirms and records a library revision upgrade onto history. */
  upgrade(libraryId: string, nextRev: string, nextParts?: readonly string[]): ILibraryLockFile {
    /** Snapshot captured prior to upgrade. */
    const before = this.#lock
    /** Upgraded lock document. */
    const after = applyLibraryUpgrade(before, libraryId, nextRev, nextParts)
    this.#lock = after
    this.#history.push({ pageId: `lib:${libraryId}`, before, after })
    return after
  }

  /** Undoes the most recent library lock upgrade. */
  undo(): ILibraryLockFile | undefined {
    const step = this.#history.undo()
    if (step === undefined) return undefined
    this.#lock = step.before
    return this.#lock
  }

  /** Re-applies the most recently undone library lock upgrade. */
  redo(): ILibraryLockFile | undefined {
    const step = this.#history.redo()
    if (step === undefined) return undefined
    this.#lock = step.after
    return this.#lock
  }
}
