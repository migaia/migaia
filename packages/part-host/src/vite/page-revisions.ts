/**
 * Revisions of one dev project's pages, so the editor can follow outside edits (an agent writing
 * files) and the dev server can refuse a whole page write that would erase one. Each refresh that
 * produces new state advances the revision; a page whose content changed without a write of this
 * server is marked with the revision that first included the change.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** No page written by the refresh itself. */
export const NO_OWN_PAGES: ReadonlySet<string> = new Set()

/** Page JSON files of `pagesDir` by absolute path, with their content (empty when no folder). */
export function readPageFiles(pagesDir: string): Map<string, string> {
  /** Page files read. */
  const pages = new Map<string, string>()
  if (!existsSync(pagesDir)) return pages
  for (const name of readdirSync(pagesDir)) {
    if (!name.endsWith('.json')) continue
    /** Absolute page path. */
    const file = join(pagesDir, name)
    pages.set(file, readFileSync(file, 'utf8'))
  }
  return pages
}

/** Page revisions of one project slot. */
export class PageRevisions {
  /** Revision of the latest state; 0 before the first refresh. */
  #rev = 0
  /** Page contents as the latest state read them, by absolute path. */
  #seen = new Map<string, string>()
  /** Revision at which an outside change of each page was first included. */
  readonly #outside = new Map<string, number>()

  /** Revision of the latest state. */
  get rev(): number {
    return this.#rev
  }

  /**
   * Records a finished refresh whose state was built from `pages` (read before the scan). Pages
   * that changed since the previous state and are not in `own` (written by this refresh's own
   * request) are outside changes.
   */
  commit(pages: ReadonlyMap<string, string>, own: ReadonlySet<string>): void {
    /** Revision of the new state. */
    const rev = this.#rev + 1
    for (const [file, content] of pages)
      if (this.#seen.get(file) !== content && !own.has(file)) this.#outside.set(file, rev)
    for (const file of this.#seen.keys())
      if (!pages.has(file) && !own.has(file)) this.#outside.set(file, rev)
    this.#seen = new Map(pages)
    this.#rev = rev
  }

  /**
   * True when a write of `file` based on revision `base` would erase an outside change: one the
   * state at `base` did not include, or one on disk that no refresh has read yet. A write without a
   * base is not checked.
   */
  stale(file: string, base: number | undefined): boolean {
    if (base === undefined) return false
    if ((this.#outside.get(file) ?? 0) > base) return true
    /** Content the latest state read. */
    const seen = this.#seen.get(file)
    return seen !== undefined && existsSync(file) && readFileSync(file, 'utf8') !== seen
  }
}

/** Base revision named by a page write's `base` query value; undefined when absent or not a number. */
export function baseRevision(value: string | null): number | undefined {
  if (value === null || value === '') return undefined
  /** Parsed revision. */
  const rev = Number(value)
  return Number.isFinite(rev) ? rev : undefined
}
