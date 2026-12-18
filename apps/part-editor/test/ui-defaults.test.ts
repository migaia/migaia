/**
 * The editor opens in select mode: a click on the canvas selects the node under it, so its settings
 * open and the delete key, the toolbar and the right-click menu act on it. Interact mode, where a
 * click runs the page's own behaviour, is one key or one pick away.
 */
import { describe, expect, it } from 'vitest'
import { computeCanvasView } from '../metadata/derives/canvas-view.ts'
import { initial as draftInitial } from '../metadata/stores/draft.ts'
import { initial as projectInitial } from '../metadata/stores/project.ts'
import { initial } from '../metadata/stores/ui.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Root node of the editor page. */
const ROOT = (
  JSON.parse(readComposed(new URL('../metadata/pages/editor.json', import.meta.url))) as {
    readonly root: {
      readonly bind?: Readonly<Record<string, unknown>>
      readonly on: Readonly<Record<string, { readonly steps: readonly unknown[] }>>
    }
  }
).root

/** Canvas view with node `selected` of a page holding two cards. */
function canvasView(selected: string) {
  const page = {
    id: 'home',
    route: '/',
    root: {
      id: 'root',
      part: 'shadcn:stack',
      children: [
        { id: 'a', part: 'theme-card' },
        { id: 'b', part: 'theme-card' }
      ]
    }
  }
  return computeCanvasView({
    draft: { ...draftInitial, page, selected },
    project: projectInitial,
    ui: initial
  } as unknown as Parameters<typeof computeCanvasView>[0])
}

describe('editor UI defaults', () => {
  it('starts with select mode on', () => {
    expect(initial.selectMode).toBe(true)
  })

  it('offers the keys of a node the actions its toolbar offers', () => {
    expect(canvasView('a').nodeActions).toEqual([
      'move-down',
      'duplicate',
      'wrap-fragment',
      'delete'
    ])
    expect(canvasView('root').nodeActions).toEqual([])
  })

  it('runs the node keys through the steps of the right-click menu', () => {
    expect(ROOT.bind?.nodeActions).toEqual({ derive: 'canvas-view', select: 'nodeActions' })
    const steps = JSON.stringify(ROOT.on.action?.steps)
    for (const action of ['move-up', 'move-down', 'duplicate', 'wrap-fragment', 'delete'])
      expect(steps).toContain(`"${action}"`)
    expect(steps).toContain('"effect":"remove-node"')
    expect(JSON.stringify(ROOT.on.mode)).toContain('"set-select-mode"')
  })
})
