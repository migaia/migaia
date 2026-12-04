/**
 * Acceptance tests for generated shadcn parts, the confirm-dialog fragment and its dismiss policy,
 * and toast interaction options. Alert-dialog dismissal is covered in overlay-split.test.tsx.
 */
import './dom-setup.ts'
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { act, createElement, type ComponentType, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildGraph,
  checkProject,
  generate,
  resolvePartId,
  scanProject,
  type IGenerateTarget
} from '@migaia/part-host'
import { testDomWindow, type ITestDomWindow } from './dom-setup.ts'
import { resolvePreviewParents, wrapInParents } from './preview-mount.ts'
import { ShadcnDialogContent } from '../src/parts/dialog-content/index.tsx'
import { ShadcnDialogTitle } from '../src/parts/dialog-title/index.tsx'
import { ShadcnDialog } from '../src/parts/dialog/index.tsx'
import { ShadcnToast } from '../src/parts/toast/index.tsx'

/** Minimal JSDOM environment bundle returned by `createDomHarness`. */
type IDomHarness = {
  readonly container: HTMLDivElement
  readonly root: Root
  readonly window: ITestDomWindow
  readonly cleanup: () => void
}

/** Loads the built `reactTarget` from `@migaia/part-plugin-react`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  /** Absolute file URL for the built React codegen target. */
  const url = pathToFileURL(
    resolve(import.meta.dirname, '../../part-plugin-react/dist/index.js')
  ).href
  /** Imported target module. */
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Renders `element` into `root` inside `act` without nesting prop callbacks inside `act`. */
function renderInAct(root: Root, element: ReactElement): void {
  act(() => {
    root.render(element)
  })
}

/** Mounts a fresh container into the bootstrapped JSDOM document and returns a cleanup harness. */
function createDomHarness(): IDomHarness {
  /** Fresh mount container attached to `document.body`. */
  const container = testDomWindow.document.createElement('div')
  testDomWindow.document.body.appendChild(container)
  /** React 19 root mounted onto `container`. */
  const root = createRoot(container)
  return {
    container,
    root,
    window: testDomWindow,
    cleanup(): void {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  }
}

/** Temporary directories created during tests and removed in `afterEach`. */
const tempDirs: string[] = []
/** Active DOM harnesses cleaned up in `afterEach`. */
const activeHarnesses: IDomHarness[] = []

afterEach(() => {
  vi.useRealTimers()
  while (activeHarnesses.length > 0) activeHarnesses.pop()?.cleanup()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a temp project configured with the shadcn plugin and returns its root path. */
function makeTempShadcnProject(pages: Readonly<Record<string, unknown>>): string {
  /** Fresh temporary project root directory. */
  const dir = mkdtempSync(join(tmpdir(), 'part-shadcn-gen-'))
  tempDirs.push(dir)
  /** Absolute path to the workspace shadcn plugin directory. */
  const pluginDir = resolve(import.meta.dirname, '..')
  writeFileSync(
    join(dir, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'shadcn-test' })
  )
  writeFileSync(
    join(dir, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: [${JSON.stringify(pluginDir)}] })\n`
  )
  mkdirSync(join(dir, 'pages'), { recursive: true })
  for (const [id, page] of Object.entries(pages)) {
    writeFileSync(join(dir, 'pages', `${id}.json`), JSON.stringify(page, null, 2))
  }
  return dir
}

describe('generated shadcn parts, confirm-dialog, and toast options', () => {
  it('generates and renders every shadcn part unit without errors', async () => {
    /** Directory listing all fine-grained shadcn part folders. */
    const partsRoot = resolve(import.meta.dirname, '../src/parts')
    /** Part ids discovered under `src/parts/`. */
    const partIds = readdirSync(partsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
    expect(partIds.length).toBeGreaterThanOrEqual(55)

    /** Child page nodes referencing every discovered shadcn part. */
    const children = partIds.map((id, idx) => ({
      id: `part-sample-${idx}`,
      part: `shadcn:${id}`,
      props: {}
    }))
    /** Temp project referencing all shadcn parts on one page. */
    const projectDir = makeTempShadcnProject({
      catalog: {
        id: 'catalog',
        route: '/',
        root: { id: 'catalog-root', part: 'shadcn:stack', children }
      }
    })
    /** Scanned project model. */
    const project = await scanProject(projectDir)
    /** Built dependency graph. */
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    /** Contract check findings. */
    const findings = checkProject(project)
    expect(findings.filter((f) => f.level === 'error')).toEqual([])

    /** React codegen target. */
    const target = await loadReactTarget()
    /** Emitted generated files. */
    const outDir = join(projectDir, '.generated')
    const written = generate(project, graph, { outDir, dev: false }, target)
    expect(written.some((file) => file.endsWith('catalog.tsx'))).toBe(true)

    for (const id of partIds) {
      /** Part module loaded directly from `src/parts/<id>/index.tsx`. */
      const mod = (await import(join(partsRoot, id, 'index.tsx'))) as {
        readonly default: { readonly component: string; readonly kind: string }
        readonly [key: string]: unknown
      }
      expect(mod.default.kind).toBe('part')
      /** Exported React component named by `definePart`. */
      const Comp = mod[mod.default.component] as ComponentType<Record<string, unknown>>
      expect(typeof Comp).toBe('function')
      /** Scanned unit of the part. */
      const unit = resolvePartId(project, `shadcn:${id}`)
      if (unit.status !== 'found') throw new Error(`shadcn:${id} not scanned`)
      /** Ancestors the editor preview mounts the part inside. */
      const parents = await resolvePreviewParents(project, projectDir, unit.unit, (props) => props)
      /** Smoke-render each part component with minimal safe props inside its preview parents. */
      const markup = renderToStaticMarkup(wrapInParents(createElement(Comp, {}), parents))
      expect(typeof markup).toBe('string')
    }
  })

  it('expands confirm-dialog fragment with default dismiss policy and respects overrides', async () => {
    /** Temp project instantiating the `shadcn:confirm-dialog` fragment. */
    const projectDir = makeTempShadcnProject({
      confirm: {
        id: 'confirm',
        route: '/confirm',
        root: {
          id: 'confirm-page',
          part: 'shadcn:stack',
          children: [{ id: 'delete-confirm', part: '', fragment: 'shadcn:confirm-dialog' }]
        }
      }
    })
    /** Scanned project and graph. */
    const project = await scanProject(projectDir)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])

    /** Emitted files map from React codegen target. */
    const target = await loadReactTarget()
    const emitted = target.emit(project, graph, {
      outDir: join(projectDir, '.generated'),
      dev: false
    })
    /** Generated TSX for the confirm page. */
    const pageCode = emitted.get(join(projectDir, '.generated', 'pages', 'confirm.tsx')) ?? ''
    // An alert dialog: its cancel and action parts close it, so Cancel needs no host wiring.
    expect(pageCode).toContain('ShadcnAlertDialog')
    expect(pageCode).toContain(
      '<Part_shadcn_alert_dialog_cancel><Node_delete_confirm__confirm_dialog_cancel /></Part_shadcn_alert_dialog_cancel>'
    )
    expect(pageCode).toContain(
      '<Part_shadcn_alert_dialog_action><Node_delete_confirm__confirm_dialog_confirm /></Part_shadcn_alert_dialog_action>'
    )
    expect(pageCode).toContain('"outside":false')
    expect(pageCode).toContain('"escape":true')
    expect(pageCode).toContain('confirm-dialog-cancel')
    expect(pageCode).toContain('confirm-dialog-confirm')

    /** Verify `ShadcnDialog` enforces `dismiss` policy at runtime in JSDOM. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)
    /** Recorded open-change events on `ShadcnDialog`. */
    const changes: boolean[] = []
    renderInAct(
      harness.root,
      createElement(
        ShadcnDialog,
        {
          defaultOpen: true,
          onOpenChange: (next: boolean) => {
            changes.push(next)
          }
        },
        createElement(
          ShadcnDialogContent,
          { dismiss: { escape: true, outside: false } },
          createElement(ShadcnDialogTitle, { text: 'Confirm Action' })
        )
      )
    )
    /** Dialog content node. */
    const dlg = harness.window.document.querySelector('[data-slot="dialog-content"]')
    expect(dlg?.getAttribute('data-dismiss-escape')).toBe('true')
    expect(dlg?.getAttribute('data-dismiss-outside')).toBe('false')
    act(() => {
      harness.window.document.dispatchEvent(
        new harness.window.KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true
        })
      )
    })
    expect(changes).toEqual([false])

    changes.length = 0
    renderInAct(
      harness.root,
      createElement(
        ShadcnDialog,
        {
          key: 'no-esc',
          defaultOpen: true,
          onOpenChange: (next: boolean) => {
            changes.push(next)
          }
        },
        createElement(
          ShadcnDialogContent,
          { dismiss: { escape: false, outside: false } },
          createElement(ShadcnDialogTitle, { text: 'Locked Dialog' })
        )
      )
    )
    act(() => {
      harness.window.document.dispatchEvent(
        new harness.window.KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true
        })
      )
    })
    expect(changes).toEqual([])
    expect(harness.window.document.querySelector('[data-slot="dialog-content"]')).not.toBeNull()
  })

  it('supports toast duration auto-dismiss, close button, swipe-to-dismiss, and action options', () => {
    vi.useFakeTimers()
    /** Isolated DOM harness for toast interactions. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)
    /** Auto-dismiss callback counter. */
    let dismissed = 0
    /** Action button callback counter. */
    let acted = 0

    renderInAct(
      harness.root,
      createElement(ShadcnToast, {
        open: true,
        title: 'Saved',
        description: 'Record persisted',
        variant: 'success',
        position: 'top-right',
        duration: 1500,
        dismissible: true,
        swipeToDismiss: true,
        actionLabel: 'Undo',
        onDismiss: () => {
          dismissed += 1
        },
        onAction: () => {
          acted += 1
        }
      })
    )
    /** Rendered toast container. */
    const toastEl = harness.window.document.querySelector('[data-slot="toast"]') as HTMLElement
    expect(toastEl.getAttribute('data-variant')).toBe('success')
    expect(toastEl.getAttribute('data-position')).toBe('top-right')
    expect(toastEl.getAttribute('data-swipe-dismiss')).toBe('true')

    /** Clicking the action button fires `onAction`. */
    const undoBtn = Array.from(toastEl.querySelectorAll('button')).find(
      (btn) => btn.textContent === 'Undo'
    )
    act(() => {
      undoBtn?.click()
    })
    expect(acted).toBe(1)

    /** Advancing timer past `duration` triggers auto-dismiss. */
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(dismissed).toBe(1)

    /** Clicking the close button triggers dismiss. */
    const closeBtn = toastEl.querySelector('[aria-label="Dismiss"]') as HTMLButtonElement
    expect(closeBtn).not.toBeNull()
    act(() => {
      closeBtn.click()
    })
    expect(dismissed).toBe(2)

    /** Horizontal pointer swipe >= 48px triggers dismiss when `swipeToDismiss` is true. */
    act(() => {
      toastEl.dispatchEvent(
        new harness.window.MouseEvent('pointerdown', { clientX: 20, bubbles: true })
      )
      toastEl.dispatchEvent(
        new harness.window.MouseEvent('pointerup', { clientX: 90, bubbles: true })
      )
    })
    expect(dismissed).toBe(3)

    /** Disabling `dismissible` and `swipeToDismiss` hides close button and ignores swipes. */
    renderInAct(
      harness.root,
      createElement(ShadcnToast, {
        open: true,
        title: 'Sticky',
        dismissible: false,
        swipeToDismiss: false,
        onDismiss: () => {
          dismissed += 1
        }
      })
    )
    /** Sticky toast element without close button or swipe. */
    const stickyEl = harness.window.document.querySelector('[data-slot="toast"]') as HTMLElement
    expect(stickyEl.querySelector('[aria-label="Dismiss"]')).toBeNull()
    expect(stickyEl.getAttribute('data-swipe-dismiss')).toBe('false')
    act(() => {
      stickyEl.dispatchEvent(
        new harness.window.MouseEvent('pointerdown', { clientX: 10, bubbles: true })
      )
      stickyEl.dispatchEvent(
        new harness.window.MouseEvent('pointerup', { clientX: 120, bubbles: true })
      )
    })
    expect(dismissed).toBe(3)
  })
})
