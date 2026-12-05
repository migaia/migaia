/**
 * The generated-files preview of the presets page is composed in `pages/presets.json` from shadcn
 * parts. The presets view gives one button row per rendered file, the open one marked, the file
 * count label, and the open file's path, block label and content; the open file falls back to the
 * first file when the chosen one is gone.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computePresetsView } from '../metadata/derives/presets-view.ts'
import { initial as presetsInitial, type IPresetsState } from '../metadata/stores/presets.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly template?: { readonly rows?: unknown; readonly itemKey?: string }
  readonly on?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Returns the node with `id` below `node`, or undefined. */
function findNode(node: unknown, id: string): IPageNode | undefined {
  if (Array.isArray(node)) {
    for (const entry of node) {
      /** Match inside this array entry. */
      const hit = findNode(entry, id)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (node === null || typeof node !== 'object') return undefined
  if ((node as IPageNode).id === id) return node as IPageNode
  for (const value of Object.values(node)) {
    /** Match inside this field. */
    const hit = findNode(value, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** The presets page node tree. */
const PRESETS_PAGE: unknown = JSON.parse(
  readFileSync(new URL('../metadata/pages/presets.json', import.meta.url), 'utf8')
)

/** Two rendered files. */
const FILES = [
  { path: 'vite.config.ts', block: 'vite', content: 'export default {}' },
  { path: 'tsconfig.json', block: '', content: '{}' }
]

/** Presets view in English with `files` rendered and `activeFile` chosen. */
function view(files: IPresetsState['files'], activeFile: string) {
  return computePresetsView({
    presets: { ...presetsInitial, files, activeFile },
    ui: { locale: 'en' }
  })
}

describe('generated files preview view', () => {
  it('marks the open file row and labels the file count', () => {
    /** View with the second file open. */
    const shown = view(FILES, 'tsconfig.json')
    expect(shown.fileRows).toEqual([
      { path: 'vite.config.ts', variant: 'outline' },
      { path: 'tsconfig.json', variant: 'secondary' }
    ])
    expect(shown.fileCountLabel).toBe('2 files')
  })

  it('shows the open file, falling back to the first one, with its block label', () => {
    expect(view(FILES, 'tsconfig.json').currentFile).toEqual({
      path: 'tsconfig.json',
      blockLabel: 'block: -',
      content: '{}'
    })
    expect(view(FILES, 'gone.ts').currentFile?.path).toBe('vite.config.ts')
    expect(view(FILES, 'gone.ts').hasCurrentFile).toBe(true)
    expect(view([], '').hasCurrentFile).toBe(false)
  })

  it('flags a status line only when there is text', () => {
    expect(view(FILES, '').hasStatus).toBe(view(FILES, '').status !== '')
  })
})

describe('generated files preview composition', () => {
  it('composes the file buttons, the open file and the reload and save buttons', () => {
    /** Preview node. */
    const preview = findNode(PRESETS_PAGE, 'presets-preview')
    expect(preview).toMatchObject({
      part: 'shadcn:stack',
      props: { testId: 'preset-file-preview' }
    })
    expect(findNode(preview, 'presets-preview-reload')?.on).toEqual({ press: 'load-presets' })
    expect(findNode(preview, 'presets-preview-save')?.on).toEqual({ press: 'save-preset' })
    expect(findNode(preview, 'presets-preview-files')).toMatchObject({
      props: { testId: 'preset-file-list' },
      template: { rows: { derive: 'presets-view', select: 'fileRows' }, itemKey: 'path' }
    })
    expect(findNode(preview, 'presets-preview-file')).toMatchObject({
      part: 'shadcn:button',
      props: { label: { $item: 'path' }, variant: { $item: 'variant' } },
      on: {
        press: {
          steps: [{ set: { store: 'presets', select: 'activeFile' }, value: { $item: 'path' } }]
        }
      }
    })
    expect(findNode(preview, 'presets-preview-current')?.when).toEqual({
      derive: 'presets-view',
      select: 'hasCurrentFile'
    })
    expect(findNode(preview, 'presets-preview-content')?.props).toMatchObject({
      testId: 'preset-file-content'
    })
  })
})
