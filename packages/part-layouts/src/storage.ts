/**
 * Layout persistence and coded error helpers (`plugins/layout/storage.ts`): Safely reads and writes
 * layout sizes, collapsed regions, and drawer state under `partom:layout:<layoutId>` in
 * `localStorage` with structured `part.layout` error reporting.
 */
import { reportError, type ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for the layout plugin runtime. */
export const LAYOUT_ERROR_SOURCE = 'part.layout' as const

/** Semantic error codes emitted by the layout plugin runtime. */
export const LayoutErrorCode = {
  /** Reading or parsing persisted layout state from Web Storage failed. */
  STORAGE_READ_FAILED: 'STORAGE_READ_FAILED',
  /** Writing serialized layout state to Web Storage failed (e.g. quota or privacy mode). */
  STORAGE_WRITE_FAILED: 'STORAGE_WRITE_FAILED',
  /** A layout consumer hook ran outside a `LayoutContext` provider (`layout:shell-grid`). */
  CONTEXT_MISSING: 'CONTEXT_MISSING'
} as const

/** Union of all layout plugin error code strings. */
export type LayoutErrorCode = keyof typeof LayoutErrorCode

/** Persisted layout payload stored under `partom:layout:<layoutId>`. */
export type IPersistedLayoutState = {
  readonly sizes?: Readonly<Record<string, number>>
  readonly collapsed?: Readonly<Record<string, boolean>>
  readonly drawerOpen?: boolean
  /**
   * Cells held by the movable regions of one grid: region id to the id of the region whose
   * generated cell it holds. Only regions away from their own cell are listed.
   */
  readonly cells?: Readonly<Record<string, string>>
}

/** Prefix applied to every layout persistence key in `localStorage`. */
export const LAYOUT_STORAGE_PREFIX = 'partom:layout:'

/**
 * Constructs a native Error tagged with `LAYOUT_ERROR_SOURCE` and `code`, preserving any original
 * `cause` so error chains remain inspectable across plugin boundaries.
 */
export function createLayoutError(
  code: LayoutErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error instance with optional cause chain preserved. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: LAYOUT_ERROR_SOURCE, code })
}

/** Computes the canonical `localStorage` key for `layoutId`. */
export function storageKeyForLayout(layoutId: string): string {
  /** Normalized non-empty layout identifier. */
  const normalized = layoutId.trim().length > 0 ? layoutId.trim() : 'default'
  return `${LAYOUT_STORAGE_PREFIX}${normalized}`
}

/** Clamps a pixel measurement to an integer inside `[minWidth, maxWidth]`. */
export function clampPixelWidth(value: number, minWidth: number, maxWidth: number): number {
  if (!Number.isFinite(value)) return Math.round(minWidth)
  /** Effective lower bound guarding inverted min/max configurations. */
  const lo = Math.min(minWidth, maxWidth)
  /** Effective upper bound guarding inverted min/max configurations. */
  const hi = Math.max(minWidth, maxWidth)
  return Math.round(Math.min(hi, Math.max(lo, value)))
}

/**
 * Returns browser `localStorage` when available and accessible, or `undefined` in SSR/restricted
 * contexts.
 */
function getSafeLocalStorage(): Storage | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    return window.localStorage
  } catch (error) {
    reportError(
      createLayoutError(LayoutErrorCode.STORAGE_READ_FAILED, 'localStorage is unavailable', error)
    )
    return undefined
  }
}

/** Validates and extracts a sanitized `IPersistedLayoutState` from parsed JSON data. */
function parsePersistedPayload(raw: unknown): IPersistedLayoutState {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  /** Candidate record view of the parsed JSON payload. */
  const obj = raw as Record<string, unknown>
  /** Validated numeric region pixel sizes. */
  const sizes: Record<string, number> = {}
  if (obj.sizes !== null && typeof obj.sizes === 'object' && !Array.isArray(obj.sizes)) {
    for (const [key, value] of Object.entries(obj.sizes as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        sizes[key] = Math.round(value)
      }
    }
  }
  /** Validated boolean region collapsed flags. */
  const collapsed: Record<string, boolean> = {}
  if (
    obj.collapsed !== null &&
    typeof obj.collapsed === 'object' &&
    !Array.isArray(obj.collapsed)
  ) {
    for (const [key, value] of Object.entries(obj.collapsed as Record<string, unknown>)) {
      if (typeof value === 'boolean') collapsed[key] = value
    }
  }
  /** Optional persisted drawer open boolean. */
  const drawerOpen = typeof obj.drawerOpen === 'boolean' ? obj.drawerOpen : undefined
  /** Validated region cells. */
  const cells = parseCells(obj.cells)
  return Object.keys(cells).length === 0
    ? { sizes, collapsed, drawerOpen }
    : { sizes, collapsed, drawerOpen, cells }
}

/**
 * Validated region cells: string ids only, and a permutation (no cell held twice, every held cell's
 * region listed too), so restored regions never overlap; anything else restores no cells.
 */
function parseCells(raw: unknown): Readonly<Record<string, string>> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  /** Cells read so far. */
  const cells: Record<string, string> = {}
  /** Held cells, to find one held twice. */
  const held = new Set<string>()
  for (const [region, cell] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof cell !== 'string' || held.has(cell)) return {}
    held.add(cell)
    cells[region] = cell
  }
  for (const cell of held) if (!Object.hasOwn(cells, cell)) return {}
  return cells
}

/**
 * Reads and parses persisted layout state for `storageKey`, reporting storage errors without
 * throwing.
 */
export function readPersistedLayout(storageKey: string): IPersistedLayoutState {
  /** Safe Web Storage handle when available. */
  const storage = getSafeLocalStorage()
  if (storage === undefined) return {}
  try {
    /** Raw JSON string saved for this layout key. */
    const raw = storage.getItem(storageKey)
    if (raw === null || raw.length === 0) return {}
    /** Parsed JSON value prior to structural validation. */
    const parsed: unknown = JSON.parse(raw)
    return parsePersistedPayload(parsed)
  } catch (error) {
    reportError(
      createLayoutError(
        LayoutErrorCode.STORAGE_READ_FAILED,
        `failed to read layout state "${storageKey}"`,
        error
      )
    )
    return {}
  }
}

/** Serializes and writes layout state to `localStorage`, reporting storage errors without throwing. */
export function writePersistedLayout(storageKey: string, state: IPersistedLayoutState): void {
  /** Safe Web Storage handle when available. */
  const storage = getSafeLocalStorage()
  if (storage === undefined) return
  try {
    storage.setItem(storageKey, JSON.stringify(state))
  } catch (error) {
    reportError(
      createLayoutError(
        LayoutErrorCode.STORAGE_WRITE_FAILED,
        `failed to persist layout state "${storageKey}"`,
        error
      )
    )
  }
}
