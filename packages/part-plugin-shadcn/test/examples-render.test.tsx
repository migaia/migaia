/**
 * The editor previews a part from its declared examples, and agents copy them as usage. So every
 * example of every `shadcn` part must render without throwing once its localized texts are
 * resolved, the way generated code resolves them, and inside the ancestors its
 * `editor.preview.parents` names, the way the editor preview mounts it.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createElement, type ComponentType, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolvePartId, scanProject, type IProject } from '@migaia/part-host'

/** One example that failed to render. */
type IRenderFailure = { readonly part: string; readonly example: number; readonly error: string }

/** One ancestor a part preview mounts the part inside. */
type IPreviewParent = { readonly part: string; readonly props?: Readonly<Record<string, unknown>> }

/** Component and props of one resolved ancestor, outermost first. */
type IResolvedParent = { readonly component: ComponentType; readonly props: object }

/** Temporary project that enables only the shadcn plugin. */
let root = ''

/** Scanned project. */
let project: IProject

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'examples-render-'))
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'ex' }))
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
  )
  project = await scanProject(root)
})

afterAll(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true })
})

/** True for a `{ zh, en }` localized text. */
function isLocalizedText(value: unknown): value is { readonly en: string } {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof (value as { en?: unknown }).en === 'string' &&
    typeof (value as { zh?: unknown }).zh === 'string'
  )
}

/** Replaces every localized text inside `value` with its English string. */
function resolveTexts(value: unknown): unknown {
  if (isLocalizedText(value)) return value.en
  if (Array.isArray(value)) return value.map(resolveTexts)
  if (value === null || typeof value !== 'object') return value
  /** Copy with resolved fields. */
  const out: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(value)) out[key] = resolveTexts(field)
  return out
}

/** Loads the component a part unit exports. */
async function loadComponent(unitPath: string, component: string): Promise<ComponentType> {
  /** Part module. */
  const mod = (await import(pathToFileURL(resolve(root, unitPath)).href)) as Record<
    string,
    ComponentType
  >
  return mod[component]!
}

/** Resolves the ancestors `parents` names to their components and resolved props. */
async function resolveParents(parents: readonly IPreviewParent[]): Promise<IResolvedParent[]> {
  /** Resolved ancestors, outermost first. */
  const out: IResolvedParent[] = []
  for (const parent of parents) {
    /** Part id resolution. */
    const res = resolvePartId(project, parent.part)
    if (res.status !== 'found' || res.unit.config.kind !== 'part') {
      throw new Error(`unknown preview parent ${parent.part}`)
    }
    out.push({
      component: await loadComponent(res.unit.path, res.unit.config.component ?? ''),
      props: resolveTexts(parent.props ?? {}) as object
    })
  }
  return out
}

/** Wraps `node` in `parents`, the last one innermost. */
function wrapInParents(node: ReactElement, parents: readonly IResolvedParent[]): ReactElement {
  /** Element built so far. */
  let wrapped = node
  for (let index = parents.length - 1; index >= 0; index -= 1) {
    wrapped = createElement(parents[index]!.component, parents[index]!.props, wrapped)
  }
  return wrapped
}

/** Renders every example of the part at `path` and records each one that throws. */
async function renderExamples(
  id: string,
  path: string,
  component: string,
  examples: readonly unknown[],
  parents: readonly IPreviewParent[],
  failures: IRenderFailure[]
): Promise<void> {
  /** Part component. */
  const comp = await loadComponent(path, component)
  /** Ancestors the preview mounts the part inside. */
  const resolved = await resolveParents(parents)
  for (const [index, example] of examples.entries()) {
    try {
      renderToStaticMarkup(
        wrapInParents(createElement(comp, resolveTexts(example) as object), resolved)
      )
    } catch (error) {
      failures.push({ part: id, example: index, error: String(error).slice(0, 120) })
    }
  }
}

describe('shadcn part examples', () => {
  it('render without throwing', async () => {
    /** Examples that threw. */
    const failures: IRenderFailure[] = []
    /** Parts rendered. */
    let parts = 0
    for (const unit of project.units.values()) {
      if (unit.kind !== 'part' || unit.config.kind !== 'part') continue
      if (!unit.id.startsWith('shadcn:') || unit.config.component === undefined) continue
      /** Examples on the part and in its editor block. */
      const examples = [...(unit.config.examples ?? []), ...(unit.config.editor?.examples ?? [])]
      parts += 1
      await renderExamples(
        unit.id,
        unit.path,
        unit.config.component,
        examples,
        (unit.config.editor?.preview as { parents?: IPreviewParent[] } | undefined)?.parents ?? [],
        failures
      )
    }
    expect(parts).toBeGreaterThan(50)
    expect(failures).toEqual([])
  })
})
