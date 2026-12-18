/**
 * Reads a page or fragment as the generator composes it: every subtree that only lives in a
 * fragment of its own because of the size limit is put back in its place. Tests then assert what a
 * page shows, not how its files are cut.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** Loose metadata node. */
type INode = Readonly<Record<string, unknown>> & {
  readonly id?: string
  readonly fragment?: string
}

/** True when every entry of `slots` only hands on the placeholder of the surrounding fragment. */
function onlyHandsOnSlots(slots: unknown): boolean {
  return Object.entries(
    (slots ?? {}) as Readonly<Record<string, { readonly slot?: string }>>
  ).every(([name, content]) => content.slot === name)
}

/**
 * Copy of `value` with the moved subtrees put back. A moved subtree left a node with its own id and
 * nothing but the fragment name, and the slots it hands on; any other use of a fragment stays as it
 * is.
 */
function compose(value: unknown, fragments: URL): unknown {
  if (Array.isArray(value)) return value.map((item) => compose(item, fragments))
  if (value === null || typeof value !== 'object') return value
  const node = value as INode
  if (
    node.fragment !== undefined &&
    node.part === '' &&
    onlyHandsOnSlots(node.slots) &&
    Object.keys(node).length === (node.slots === undefined ? 3 : 4)
  ) {
    const file = new URL(`${node.fragment}.json`, fragments)
    const moved = existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as { readonly root: INode }).root
      : undefined
    if (moved?.id === node.id) return compose(moved, fragments)
  }
  return Object.fromEntries(Object.entries(node).map(([key, v]) => [key, compose(v, fragments)]))
}

/**
 * Text of the metadata file `path` (`…/metadata/pages/<id>.json`, URL or absolute path) with moved
 * subtrees put back.
 */
export function readComposed(path: URL | string): string {
  const file = typeof path === 'string' ? pathToFileURL(path) : path
  const document = JSON.parse(readFileSync(file, 'utf8')) as unknown
  return `${JSON.stringify(compose(document, new URL('../fragments/', file)), null, 2)}\n`
}

/** Names of the fragments in `value` that hold a moved subtree, added to `out`. */
function movedIn(value: unknown, out: Set<string>): void {
  if (value === null || typeof value !== 'object') return
  const node = value as INode
  if (node.fragment !== undefined && node.fragment === node.id?.toLowerCase())
    out.add(node.fragment)
  for (const child of Object.values(value)) movedIn(child, out)
}

/**
 * Every page and shared fragment of metadata folder `metadata` with moved subtrees put back. A
 * fragment that only holds a moved subtree is left out, so no node appears twice.
 */
export function composedDocuments(metadata: URL): readonly unknown[] {
  const files = ['pages/', 'fragments/'].flatMap((dir) =>
    readdirSync(new URL(dir, metadata))
      .filter((name) => name.endsWith('.json') && !name.endsWith('.schema.json'))
      .map((name) => new URL(name, new URL(dir, metadata)))
  )
  /** Fragments that hold a moved subtree. */
  const moved = new Set<string>()
  for (const file of files) movedIn(JSON.parse(readFileSync(file, 'utf8')), moved)
  return files
    .filter((file) => !moved.has(file.pathname.split('/fragments/')[1]?.replace('.json', '') ?? ''))
    .map((file) => JSON.parse(readComposed(file)) as unknown)
}
