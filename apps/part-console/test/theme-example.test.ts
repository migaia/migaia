/**
 * Theme strategy choice of the new-project wizard:
 *
 * - It is a radio group, and one code block under it shows the code of the picked strategy;
 * - That code is the sample card the project gets, and the manifest preview shows the stylesheet
 *   lines the service writes.
 */
import {
  deriveThemeCssEntries,
  THEME_SAMPLE_PATH,
  themeSampleNodes,
  themeSampleSource
} from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import { computeNewProjectDraft } from '../metadata/derives/new-project-draft.ts'
import { readComposed } from './composed-metadata.ts'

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
  it('shows the card the project gets with the picked strategy', () => {
    for (const mode of ['global-style', 'style-hooks', 'hybrid'] as const) {
      const example = draft(mode).themeExample
      expect(example).toContain(`// ${THEME_SAMPLE_PATH}\n${themeSampleSource(mode).trim()}`)
      for (const node of themeSampleNodes(mode))
        for (const [hook, value] of Object.entries(node.style ?? {}))
          expect(example).toContain(`"${hook}": "${value}"`)
    }
    // The project's pages hold no card, so the usage lines may not claim a page file.
    expect(draft('hybrid').themeExample).not.toContain('pages/home.json')
    expect(draft('global-style').themeExample).not.toContain('styleHooks')
    expect(draft('hybrid').themeExample).not.toBe(draft('style-hooks').themeExample)
    expect(draft(undefined).themeExample).toBe(draft('hybrid').themeExample)
  })

  it('previews the entry stylesheet the service writes, under its chosen name', () => {
    for (const mode of ['global-style', 'style-hooks', 'hybrid'] as const)
      for (const entryCss of ['root.css', 'main.css'] as const) {
        const preview = draft(mode, entryCss).derivedManifestPreview
        expect(preview).toContain(entry(mode, entryCss))
        // The service writes no such import, so the preview may not promise it.
        expect(preview).not.toContain("'tailwindcss'")
      }
  })

  it('is a radio group with the code block right under it', () => {
    const page = JSON.parse(
      readComposed(new URL('../metadata/pages/create-project.json', import.meta.url))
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
