/**
 * Overlay open-state preview: in dev builds an overlay node (its part declares the `trigger` slot
 * and an `open` prop) reads its preview open state, and the open props are spread after the node's
 * own props so they win; other nodes and prod builds get nothing. The runtime registry opens a node
 * on the editor's `part-preview:set-open` message, and when the overlay asks to close (Escape,
 * outside click) it clears the state and tells the editor.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import {
  PREVIEW_OPEN_CLOSED_MESSAGE_TYPE,
  PREVIEW_OPEN_MESSAGE_TYPE,
  previewOpenProps,
  subscribePreviewOpen
} from '../src/runtime/index.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes UTF-8 `text` at project-relative `relPath`, creating parent directories. */
function putFile(root: string, relPath: string, text: string): void {
  /** Absolute file path inside `root`. */
  const fullPath = join(root, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, text, 'utf8')
}

/** Source of a local part with `props` and an optional slot list. */
function partSource(component: string, props: string, slots?: readonly string[]): string {
  /** Slot declaration text, empty when the part declares none. */
  const slotText = slots === undefined ? '' : `, slots: ${JSON.stringify(slots)}`
  return `import { definePart } from '@migaia/part-host'
export default definePart({ component: '${component}', container: true, props: ${props}, events: ['openChange']${slotText} })
export function ${component}() { return null }
`
}

/** Generates a page with an overlay `o1` and a button `b1`; returns the page module source. */
async function generateOverlayPage(dev: boolean): Promise<string> {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-overlay-preview-'))
  tempDirs.push(root)
  putFile(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  putFile(root, 'parts/sheet/index.tsx', partSource('Sheet', "{ open: 'boolean' }", ['trigger']))
  putFile(root, 'parts/btn/index.tsx', partSource('Btn', "{ label: 'string' }"))
  putFile(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'o1',
        part: 'sheet',
        props: { open: false },
        slots: { trigger: { id: 't1', part: 'btn' } },
        children: [{ id: 'b1', part: 'btn' }]
      }
    })
  )
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output directory receiving generated React modules. */
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev }, reactTarget)
  return readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
}

describe('overlay preview emission', () => {
  it('reads the preview open state on the overlay only, after its own props', async () => {
    const source = await generateOverlayPage(true)
    expect(source).toContain('usePreviewOpenProps("o1")')
    expect(source).not.toContain('usePreviewOpenProps("b1")')
    expect(source).not.toContain('usePreviewOpenProps("t1")')
    /** The overlay's JSX opening tag. */
    const tag = /<Part_\w*sheet\b[^>]*>/.exec(source)?.[0] ?? ''
    expect(tag.indexOf('{...(previewOpen')).toBeGreaterThan(tag.indexOf('open={'))
  })

  it('emits nothing for the open preview in prod', async () => {
    expect(await generateOverlayPage(false)).not.toContain('usePreviewOpenProps')
  })
})

describe('overlay preview registry', () => {
  it('opens on the editor message and reports a close back to the editor', () => {
    /** Messages the preview posted to the editor window. */
    const toEditor: unknown[] = []
    /** Fake preview window: an event target whose parent records posted messages. */
    const win = Object.assign(new EventTarget(), {
      parent: { postMessage: (message: unknown) => toEditor.push(message) }
    })
    /** Global view used to install the fake window. */
    const globals = globalThis as Record<string, unknown>
    /** Window present before the test, restored at the end. */
    const saved = globals.window
    globals.window = win
    try {
      /** Number of notifications of `o1`. */
      let notified = 0
      const unsubscribe = subscribePreviewOpen('o1', () => (notified += 1))
      win.dispatchEvent(
        new MessageEvent('message', {
          data: { type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'o1', open: true }
        })
      )
      expect(notified).toBe(1)
      /** Open props while previewed. */
      const props = previewOpenProps('o1')
      expect(props?.open).toBe(true)
      expect(previewOpenProps('o1')).toBe(props)
      expect(previewOpenProps('b1')).toBeUndefined()

      props?.onOpenChange(true)
      expect(previewOpenProps('o1')).toBe(props)
      props?.onOpenChange(false)
      expect(previewOpenProps('o1')).toBeUndefined()
      expect(notified).toBe(2)
      expect(toEditor).toEqual([{ type: PREVIEW_OPEN_CLOSED_MESSAGE_TYPE, nodeId: 'o1' }])

      // The editor closing it is not echoed back.
      win.dispatchEvent(
        new MessageEvent('message', {
          data: { type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'o1', open: true }
        })
      )
      win.dispatchEvent(
        new MessageEvent('message', {
          data: { type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'o1', open: false }
        })
      )
      expect(previewOpenProps('o1')).toBeUndefined()
      expect(toEditor).toHaveLength(1)
      unsubscribe()
    } finally {
      globals.window = saved
    }
  })
})

describe('overlay preview after a frame reload', () => {
  it('keeps an open message that arrives before any overlay node subscribes', async () => {
    /** Fake preview window present when the runtime module loads. */
    const win = Object.assign(new EventTarget(), { parent: { postMessage: () => undefined } })
    /** Global view used to install the fake window. */
    const globals = globalThis as Record<string, unknown>
    /** Window present before the test, restored at the end. */
    const saved = globals.window
    globals.window = win
    try {
      vi.resetModules()
      /** Runtime loaded fresh in the reloaded frame. */
      const runtime = await import('../src/runtime/preview-open.ts')
      // The canvas posts on the frame's load, before React has rendered the overlay node.
      win.dispatchEvent(
        new MessageEvent('message', {
          data: { type: runtime.PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'o1', open: true }
        })
      )
      expect(runtime.previewOpenProps('o1')?.open).toBe(true)
    } finally {
      globals.window = saved
    }
  })
})
