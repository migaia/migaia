/**
 * Modification stamps of a project's own module sources (messages, effects, parts, stores...).
 *
 * One edit can write a source and the page that reads it, for example a message catalog and the
 * page that now references the new key. The refresh pushes the generated page to the browser at
 * once, while the source would wait for the file watcher, which is late under load: the preview
 * then shows the page with a message key instead of its text until the watcher catches up.
 * Comparing stamps across refreshes lets the refresh push the changed sources too, before the pages
 * generated from them.
 */
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** File names served as modules: scripts and stylesheets. */
const MODULE_SOURCE = /\.(?:[cm]?[jt]sx?|css)$/

/** Directory skipped by the walk: dependencies and dot directories (generated output, caches). */
function isSkippedDir(name: string): boolean {
  return name === 'node_modules' || name.startsWith('.')
}

/** Adds the stamp (`mtimeMs:size`) of every module source under `dir` to `stamps`. */
function collectSourceStamps(dir: string, stamps: Map<string, string>): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    /** Absolute entry path. */
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!isSkippedDir(entry.name)) collectSourceStamps(path, stamps)
    } else if (entry.isFile() && MODULE_SOURCE.test(entry.name)) {
      /** File status at read time. */
      const stat = statSync(path)
      stamps.set(path, `${stat.mtimeMs}:${stat.size}`)
    }
  }
}

/** Stamps of every module source under project `root`, keyed by absolute path. */
export function readSourceStamps(root: string): ReadonlyMap<string, string> {
  /** Collected stamps. */
  const stamps = new Map<string, string>()
  collectSourceStamps(root, stamps)
  return stamps
}

/**
 * Sources in `next` that are new or changed since `previous`. Nothing is reported without a
 * previous reading: the first refresh only records the stamps.
 */
export function changedSources(
  previous: ReadonlyMap<string, string> | undefined,
  next: ReadonlyMap<string, string>
): string[] {
  /** Changed source paths. */
  const changed: string[] = []
  if (previous === undefined) return changed
  for (const [path, stamp] of next) {
    if (previous.get(path) !== stamp) changed.push(path)
  }
  return changed
}
