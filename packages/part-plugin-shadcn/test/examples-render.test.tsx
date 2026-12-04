/**
 * The editor previews a part from its declared examples, and agents copy them as usage. So every
 * example of every `shadcn` part must render without throwing once its localized texts are
 * resolved, the way generated code resolves them, and inside the ancestors its
 * `editor.preview.parents` names, the way the editor preview mounts it.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { scanProject, type IProject, type IUnit } from '@migaia/part-host'
import { loadPartComponent, resolvePreviewParents, wrapInParents } from './preview-mount.ts'

/** One example that failed to render. */
type IRenderFailure = { readonly part: string; readonly example: number; readonly error: string }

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

/** Renders every example of `unit` inside its preview parents and records each one that throws. */
async function renderExamples(
  unit: IUnit,
  examples: readonly unknown[],
  failures: IRenderFailure[]
): Promise<void> {
  /** Part component. */
  const comp = await loadPartComponent(root, unit)
  /** Ancestors the preview mounts the part inside. */
  const parents = await resolvePreviewParents(
    project,
    root,
    unit,
    (props) => resolveTexts(props) as object
  )
  for (const [index, example] of examples.entries()) {
    try {
      renderToStaticMarkup(
        wrapInParents(createElement(comp, resolveTexts(example) as object), parents)
      )
    } catch (error) {
      failures.push({ part: unit.id, example: index, error: String(error).slice(0, 120) })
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
      await renderExamples(unit, examples, failures)
    }
    expect(parts).toBeGreaterThan(50)
    expect(failures).toEqual([])
  })
})
