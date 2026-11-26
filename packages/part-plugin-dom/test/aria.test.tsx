import { useEffect, useRef } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { commands } from 'vitest/browser'
import type { IPage, IPageNode } from '@migaia/part-host'
import type { INodeEmitState, IPageEmitCtx } from '@migaia/part-host/emit'
import {
  applyAriaAttributes,
  ariaLayerEmitter,
  deriveBehaviorAria,
  DomErrorCode,
  ERROR_SOURCE,
  validateNodeAria
} from '../src/index.ts'
import { mountReact, type IMountedTestRoot } from './helpers/react-mount.ts'

/** Active mounted React roots cleaned up after each test. */
const mountedRoots: IMountedTestRoot[] = []

afterEach(async () => {
  while (mountedRoots.length > 0) {
    /** Most recently mounted React root handle. */
    const root = mountedRoots.pop()
    if (root !== undefined) await root.unmount()
  }
})

/** Props accepted by `DerivedAriaSurface`. */
type IDerivedAriaSurfaceProps = {
  readonly node: IPageNode
}

/** Test component applying validated derived and explicit ARIA attributes to a real DOM surface. */
function DerivedAriaSurface(props: IDerivedAriaSurfaceProps) {
  /** Target dialog surface element receiving derived ARIA attributes. */
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  /** Validated merged ARIA attribute map. */
  const attrs = validateNodeAria(props.node)

  useEffect(() => {
    if (surfaceRef.current !== null) {
      applyAriaAttributes(surfaceRef.current, attrs)
    }
  }, [attrs])

  return (
    <div>
      <h2 id="dlg-title">Confirm Action</h2>
      <p id="dlg-desc">This action cannot be undone.</p>
      <div ref={surfaceRef} data-testid="aria-dialog">
        Dialog body
      </div>
    </div>
  )
}

/** Creates a minimal node emit state for generation-time `ariaLayerEmitter` assertions. */
function createEmitState(): INodeEmitState {
  return {
    name: 'Node_dlg',
    inTemplate: false,
    parentFree: false,
    hoisted: [],
    lines: [],
    props: [],
    nodeStoreVars: new Map(),
    nodeContextVars: new Map(),
    extraAttrs: new Map(),
    needT: false,
    needsObserverRef: false,
    needsMountedRef: false
  }
}

describe('derived ARIA attributes, override rejection, and IDREF checking', () => {
  it('renders derived role and aria-* attributes into the DOM', async () => {
    /** Dialog node declaring behavior semantics and one non-conflicting explicit ARIA attribute. */
    const dialogNode: IPageNode = {
      id: 'confirm-dialog',
      part: 'box',
      behavior: {
        role: 'dialog',
        labelledBy: 'dlg-title',
        describedBy: 'dlg-desc',
        controls: 'dlg-panel',
        open: true
      },
      aria: {
        live: 'polite'
      }
    }

    /** Derived attributes directly computed from `dialogNode.behavior`. */
    const derived = deriveBehaviorAria(dialogNode.behavior)
    expect(derived).toEqual({
      role: 'dialog',
      'aria-modal': true,
      'aria-labelledby': 'dlg-title',
      'aria-describedby': 'dlg-desc',
      'aria-controls': 'dlg-panel',
      'aria-expanded': true
    })

    /** Mounted DOM surface verifying attributes are present on the rendered element. */
    const mounted = await mountReact(<DerivedAriaSurface node={dialogNode} />)
    mountedRoots.push(mounted)

    /** Rendered dialog DOM element. */
    const el = mounted.container.querySelector('[data-testid="aria-dialog"]')!
    expect(el.getAttribute('role')).toBe('dialog')
    expect(el.getAttribute('aria-modal')).toBe('true')
    expect(el.getAttribute('aria-labelledby')).toBe('dlg-title')
    expect(el.getAttribute('aria-describedby')).toBe('dlg-desc')
    expect(el.getAttribute('aria-controls')).toBe('dlg-panel')
    expect(el.getAttribute('aria-expanded')).toBe('true')
    expect(el.getAttribute('aria-live')).toBe('polite')
  })

  it('rejects generation-time attempts to override behavior-derived ARIA attributes', () => {
    /** Node attempting to override derived `aria-modal` via explicit `node.aria.modal`. */
    const conflictingNode: IPageNode = {
      id: 'bad-dialog',
      part: 'box',
      behavior: {
        role: 'dialog',
        labelledBy: 'dlg-title',
        open: true
      },
      aria: {
        modal: false
      }
    }

    /** Captured coded error thrown during validation. */
    let caught: unknown
    try {
      ariaLayerEmitter.emit?.({} as IPageEmitCtx, createEmitState(), conflictingNode, {} as never)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Error)
    expect((caught as { readonly source?: string; readonly code?: string }).source).toBe(
      ERROR_SOURCE
    )
    expect((caught as { readonly source?: string; readonly code?: string }).code).toBe(
      DomErrorCode.ARIA_DERIVED_OVERRIDE
    )

    /** Attempting to override derived `aria-labelledby` also throws `ARIA_DERIVED_OVERRIDE`. */
    let caughtLabel: unknown
    try {
      validateNodeAria({
        id: 'bad-label',
        part: 'box',
        behavior: { labelledBy: 'dlg-title' },
        aria: { labelledby: 'other-title' }
      })
    } catch (error) {
      caughtLabel = error
    }
    expect((caughtLabel as { readonly code?: string })?.code).toBe(
      DomErrorCode.ARIA_DERIVED_OVERRIDE
    )
  })

  it('catches dangling ARIA IDREFs via aria.idref-exists during generation checks', async () => {
    /** Page with dangling `aria.labelledby` and `behavior.describedBy` references. */
    const invalidPage: IPage = {
      id: 'dangling-aria',
      path: 'pages/dangling-aria.json',
      root: {
        id: 'page-root',
        part: 'box',
        children: [
          {
            id: 'dialog-node',
            part: 'box',
            aria: { labelledby: 'missing-title-id' },
            behavior: { role: 'dialog', describedBy: 'missing-desc-id' }
          }
        ]
      }
    }

    /** Findings returned by real `@migaia/part-host` `checkProject`. */
    const badFindings = await commands.checkPageFixture(invalidPage)
    /** Error messages referencing `ARIA_IDREF_MISSING`. */
    const idrefErrors = badFindings.filter((f) => f.message.includes('ARIA_IDREF_MISSING'))
    expect(idrefErrors).toHaveLength(2)
    expect(idrefErrors[0].message).toContain('missing-title-id')
    expect(idrefErrors[1].message).toContain('missing-desc-id')

    /** Valid page where every referenced ID exists on the same page. */
    const validPage: IPage = {
      id: 'valid-aria',
      path: 'pages/valid-aria.json',
      root: {
        id: 'page-root',
        part: 'box',
        children: [
          { id: 'dlg-title', part: 'box' },
          { id: 'dlg-desc', part: 'box' },
          {
            id: 'dialog-node',
            part: 'box',
            aria: { labelledby: 'dlg-title' },
            behavior: { role: 'dialog', describedBy: 'dlg-desc' }
          }
        ]
      }
    }
    /** Findings for the valid page must contain zero ARIA IDREF errors. */
    const goodFindings = await commands.checkPageFixture(validPage)
    expect(goodFindings.filter((f) => f.message.includes('ARIA_IDREF_MISSING'))).toHaveLength(0)
  })
})
