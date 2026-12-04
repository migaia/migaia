/**
 * Test helper that mounts a part the way the editor preview does: inside the ancestors its
 * `editor.preview.parents` names, outermost first, with their props. Parts such as a dialog title
 * throw outside their Radix parent, so every render-all test goes through this helper.
 */
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createElement, type ComponentType, type ReactElement } from 'react'
import { resolvePartId, type IProject, type IUnit } from '@migaia/part-host'

/** One ancestor a part preview mounts the part inside. */
type IPreviewParent = { readonly part: string; readonly props?: Readonly<Record<string, unknown>> }

/** Component and props of one resolved ancestor, outermost first. */
export type IResolvedParent = { readonly component: ComponentType; readonly props: object }

/** Loads the component a part unit exports, resolving its path against `root`. */
export async function loadPartComponent(root: string, unit: IUnit): Promise<ComponentType> {
  if (unit.config.kind !== 'part') throw new Error(`${unit.id} is not a part`)
  /** Part module. */
  const mod = (await import(pathToFileURL(resolve(root, unit.path)).href)) as Record<
    string,
    ComponentType
  >
  return mod[unit.config.component ?? '']!
}

/**
 * Resolves the ancestors `unit` declares in `editor.preview.parents` to their components, with
 * props passed through `mapProps` (localized texts resolved by the caller). Throws on an ancestor
 * that names no part.
 */
export async function resolvePreviewParents(
  project: IProject,
  root: string,
  unit: IUnit,
  mapProps: (props: Readonly<Record<string, unknown>>) => object
): Promise<IResolvedParent[]> {
  /** Declared ancestors. */
  const parents =
    unit.config.kind === 'part'
      ? ((unit.config.editor?.preview as { parents?: IPreviewParent[] } | undefined)?.parents ?? [])
      : []
  /** Resolved ancestors, outermost first. */
  const out: IResolvedParent[] = []
  for (const parent of parents) {
    /** Part id resolution. */
    const res = resolvePartId(project, parent.part)
    if (res.status !== 'found') throw new Error(`unknown preview parent ${parent.part}`)
    out.push({
      component: await loadPartComponent(root, res.unit),
      props: mapProps(parent.props ?? {})
    })
  }
  return out
}

/** Wraps `node` in `parents`, the last one innermost. */
export function wrapInParents(
  node: ReactElement,
  parents: readonly IResolvedParent[]
): ReactElement {
  /** Element built so far. */
  let wrapped = node
  for (let index = parents.length - 1; index >= 0; index -= 1) {
    wrapped = createElement(parents[index]!.component, parents[index]!.props, wrapped)
  }
  return wrapped
}
