import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkProject,
  HostErrorCode,
  scanProject,
  type IPage,
  type IPageNode
} from '@migaia/part-host'
import type { INodeEmitState, IPageEmitCtx } from '@migaia/part-host/emit'
import {
  DomErrorCode,
  ERROR_SOURCE,
  layoutLayerEmitter,
  validateLayoutContainer,
  validatePageLayoutRegions
} from '../src/index.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    /** Temporary directory to delete. */
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Captures the error thrown by `fn` for coded error assertions. */
function captureError(fn: () => void): unknown {
  try {
    fn()
    return undefined
  } catch (error) {
    return error
  }
}

describe('layout region slot validation at generation time', () => {
  it('rejects layout regions placed into mismatched, unknown, duplicate, or non-layout slots', () => {
    /** Valid shell-grid layout with regions in matching slots passes cleanly. */
    const validPage: IPage = {
      id: 'workspace',
      path: 'pages/workspace.json',
      root: {
        id: 'shell',
        part: 'layout:shell-grid',
        slots: {
          header: { id: 'hdr', part: 'layout:region', props: { regionId: 'header' } },
          sidebar: { id: 'nav', part: 'layout:region', props: { regionId: 'sidebar' } },
          main: { id: 'content', part: 'layout:region', props: { regionId: 'main' } }
        }
      }
    }
    expect(() => validatePageLayoutRegions(validPage)).not.toThrow()

    /** Case 1: sidebar region placed into the header slot fails at generation time. */
    const wrongSlotNode: IPageNode = {
      id: 'shell-wrong-slot',
      part: 'layout:shell-grid',
      slots: {
        header: { id: 'misplaced-nav', part: 'layout:region', props: { regionId: 'sidebar' } }
      }
    }
    /** Coded error for mismatched region/slot placement. */
    const wrongSlotError = captureError(() =>
      layoutLayerEmitter.emit?.(
        {} as IPageEmitCtx,
        {} as INodeEmitState,
        wrongSlotNode,
        {} as never
      )
    )
    expect(wrongSlotError).toBeInstanceOf(Error)
    expect((wrongSlotError as { readonly source?: string; readonly code?: string }).source).toBe(
      ERROR_SOURCE
    )
    expect((wrongSlotError as { readonly source?: string; readonly code?: string }).code).toBe(
      DomErrorCode.LAYOUT_REGION_SLOT_INVALID
    )

    /** Case 2: region placed into an undeclared slot fails with `LAYOUT_REGION_SLOT_INVALID`. */
    const unknownSlotError = captureError(() =>
      validateLayoutContainer({
        id: 'shell-unknown-slot',
        part: 'layout:shell-grid',
        slots: {
          banner: { id: 'bad-slot', part: 'layout:region', props: { regionId: 'header' } }
        }
      })
    )
    expect((unknownSlotError as { readonly code?: string })?.code).toBe(
      DomErrorCode.LAYOUT_REGION_SLOT_INVALID
    )

    /** Case 3: duplicate region inside one layout container fails. */
    const duplicateError = captureError(() =>
      validateLayoutContainer({
        id: 'shell-dup',
        part: 'layout:shell-grid',
        children: [
          { id: 's1', part: 'layout:region', props: { regionId: 'sidebar' } },
          { id: 's2', part: 'layout:region', props: { regionId: 'sidebar' } }
        ]
      })
    )
    expect((duplicateError as { readonly code?: string })?.code).toBe(
      DomErrorCode.LAYOUT_REGION_SLOT_INVALID
    )

    /** Case 4: region placed outside any layout container fails. */
    const orphanError = captureError(() =>
      validatePageLayoutRegions({
        id: 'orphan',
        path: 'pages/orphan.json',
        root: {
          id: 'plain-box',
          part: 'box',
          children: [{ id: 'orphan-region', part: 'layout:region', props: { regionId: 'main' } }]
        }
      })
    )
    expect((orphanError as { readonly code?: string })?.code).toBe(
      DomErrorCode.LAYOUT_REGION_SLOT_INVALID
    )
  })

  it('rejects unknown and missing required slots on a layout fragment during checkProject', async () => {
    /** Temporary project hosting a layout fragment with declared header/main slots. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-dom-layout-slots-'))
    tempDirs.push(root)
    mkdirSync(join(root, 'parts', 'box'), { recursive: true })
    mkdirSync(join(root, 'fragments'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    writeFileSync(
      join(root, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'layout-check' })
    )
    writeFileSync(
      join(root, 'parts', 'box', 'index.tsx'),
      "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, container: true })\nexport function Box(props: any) { return props.children ?? null }\n"
    )
    writeFileSync(
      join(root, 'fragments', 'app-layout.json'),
      JSON.stringify({
        id: 'app-layout',
        slots: {
          header: { required: true },
          main: { required: true }
        },
        root: {
          id: 'layout-root',
          part: 'box',
          children: [
            { id: 'header-slot', part: 'box', slot: 'header' },
            { id: 'main-slot', part: 'box', slot: 'main' }
          ]
        }
      })
    )
    writeFileSync(
      join(root, 'pages', 'bad-layout.json'),
      JSON.stringify({
        id: 'bad-layout',
        route: '/',
        root: {
          id: 'page-root',
          part: 'box',
          children: [
            {
              id: 'use-layout',
              part: '',
              fragment: 'app-layout',
              slots: {
                header: { id: 'hdr', part: 'box' },
                wrongSlot: { id: 'bad', part: 'box' }
              }
            }
          ]
        }
      })
    )

    /** Scanned project and contract findings. */
    const project = await scanProject(root)
    const findings = checkProject(project)
    expect(findings.some((f) => f.message.includes(HostErrorCode.UNKNOWN_SLOT))).toBe(true)
    expect(findings.some((f) => f.message.includes(HostErrorCode.MISSING_REQUIRED_SLOT))).toBe(true)
  })
})
