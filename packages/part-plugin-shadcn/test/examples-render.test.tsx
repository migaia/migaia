/**
 * The editor previews a part from its declared examples, and agents copy them as usage. So every
 * example of every `shadcn` part must render without throwing once its localized texts are
 * resolved, the way generated code resolves them.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { scanProject, type IProject } from '@migaia/part-host'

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

/** Renders every example of the part at `path` and records each one that throws. */
async function renderExamples(
  id: string,
  path: string,
  component: string,
  examples: readonly unknown[],
  failures: IRenderFailure[]
): Promise<void> {
  /** Part module. */
  const mod = (await import(pathToFileURL(path).href)) as Record<string, ComponentType>
  for (const [index, example] of examples.entries()) {
    try {
      renderToStaticMarkup(createElement(mod[component]!, resolveTexts(example) as object))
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
        resolve(root, unit.path),
        unit.config.component,
        examples,
        failures
      )
    }
    expect(parts).toBeGreaterThan(50)
    expect(failures).toEqual([])
  })
})
