/**
 * Theme strategy choice of the new-project wizard:
 *
 * - It is a radio group, and one code block under it shows the code of the picked strategy;
 * - The stylesheet lines in that block and in the manifest preview are the ones the service writes.
 */
import { readFileSync } from 'node:fs'
import { deriveThemeCssEntries } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import { computeNewProjectDraft } from '../metadata/derives/new-project-draft.ts'

/** Node of a page document. */
type INode = {
  readonly id?: string
  readonly part?: string
  readonly field?: string
  readonly bind?: { readonly text?: unknown }
  readonly children?: readonly INode[]
}

/** Draft values with theme `mode` and `entryCss`. */
function draft(mode: unknown, entryCss = 'root.css') {
  return computeNewProjectDraft(
    { session: { locale: 'zh' }, ui: {}, catalog: {} },
    { themeMode: mode, entryCss }
  )
}

/** Entry stylesheet the service writes for `mode`. */
function entry(mode: 'global-style' | 'style-hooks' | 'hybrid', entryCss: 'root.css' | 'main.css') {
  return String(
    deriveThemeCssEntries({
      strategy: { mode, entryCss, tokenCss: 'token.css', importTokensInEntry: true },
      tokens: {}
    })[entryCss]
  ).trim()
}

/** First node with `id` below `node`. */
function find(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    const found = find(child, id)
    if (found !== undefined) return found
  }
  return undefined
}

describe('theme strategy choice', () => {
  it('shows the code of the picked strategy', () => {
    const global = draft('global-style').themeExample
    expect(global).toContain('background: var(--surface)')
    expect(global).not.toContain('styleHooks')
    const hooks = draft('style-hooks').themeExample
    expect(hooks).toContain("styleHooks: { 'card-bg': 'token' }")
    expect(hooks).toContain('"style": { "card-bg": "var(--accent)" }')
    expect(hooks).toContain('background: var(--card-bg);')
    const hybrid = draft('hybrid').themeExample
    // Hybrid keeps the token as the default of the hook, in one rule.
    expect(hybrid).toContain('background: var(--card-bg, var(--surface));')
    expect(hybrid).toContain("styleHooks: { 'card-bg': 'token' }")
    expect(draft(undefined).themeExample).toBe(hybrid)
  })

  it('shows the entry stylesheet the service writes, under its chosen name', () => {
    for (const mode of ['global-style', 'style-hooks', 'hybrid'] as const)
      for (const entryCss of ['root.css', 'main.css'] as const) {
        const view = draft(mode, entryCss)
        expect(view.themeExample).toContain(`/* themes/${entryCss} */\n${entry(mode, entryCss)}`)
        expect(view.derivedManifestPreview).toContain(entry(mode, entryCss))
        // The service writes no such import, so neither text may promise it.
        expect(view.themeExample + view.derivedManifestPreview).not.toContain("'tailwindcss'")
      }
  })

  it('is a radio group with the code block right under it', () => {
    const page = JSON.parse(
      readFileSync(new URL('../metadata/pages/create-project.json', import.meta.url), 'utf8')
    ) as { readonly root?: INode } & INode
    const group = find(page.root ?? page, 'create-proj-theme-mode-group')
    const children = group?.children ?? []
    const at = children.findIndex((child) => child.id === 'create-proj-theme-mode')
    expect(children[at]).toMatchObject({
      part: 'shadcn:radio-group',
      field: 'newProjectThemeMode'
    })
    expect(children[at + 1]).toMatchObject({
      id: 'create-proj-theme-example',
      bind: { text: { derive: 'new-project-draft', select: 'themeExample' } }
    })
  })
})
