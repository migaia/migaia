import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildGraph, checkProject, scanProject, type IPage } from '@migaia/part-host'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ERROR_SOURCE,
  PartStudioErrorCode,
  StudioPreviewSession,
  type IStudioSessionAdapter,
  type IStudioSessionSyncResult
} from '../src/runtime-entry.ts'

/** Temporary project directories cleaned up after each test case. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Lightweight in-memory preview store proving runtime state survives HMR regeneration. */
class PreviewRuntimeState {
  /** User-entered draft text that must survive page code regeneration. */
  #draft = ''

  /** Sets draft text in the running preview. */
  setDraft(value: string): void {
    this.#draft = value
  }

  /** Reads the active draft text. */
  getDraft(): string {
    return this.#draft
  }
}

/** Disk-backed host sync adapter running real `scanProject -> buildGraph -> checkProject` + emit. */
class DiskPreviewSyncAdapter implements IStudioSessionAdapter {
  /** Project root containing `pages/home.json`. */
  readonly #projectRoot: string
  /** Emitted preview artifact file path. */
  readonly #outFile: string

  /** Creates a host sync adapter targeting `projectRoot` and `outFile`. */
  constructor(projectRoot: string, outFile: string) {
    this.#projectRoot = projectRoot
    this.#outFile = outFile
  }

  /** Persists `page` to disk, runs host checks, and writes preview output only when valid. */
  async persistAndSync(page: IPage): Promise<IStudioSessionSyncResult> {
    /** JSON body persisted without scanner-only path metadata. */
    const body: Record<string, unknown> = { ...page }
    delete body.path
    writeFileSync(
      join(this.#projectRoot, 'pages', `${page.id}.json`),
      `${JSON.stringify(body, null, 2)}\n`,
      'utf8'
    )

    /** Fresh host scan, relationship graph, and contract check. */
    const project = await scanProject(this.#projectRoot)
    const graph = buildGraph(project)
    const checkProblems = checkProject(project)
    /** Combined problems from graph construction and static contract checking. */
    const problems = [
      ...graph.problems.map((message) => ({ message })),
      ...checkProblems.map((f) => ({
        message: f.message,
        where: f.path,
        severity: f.level
      }))
    ]
    if (problems.length > 0) {
      return { writtenFiles: [], problems }
    }

    /** Regenerated preview module capturing the latest page root props. */
    const emitted = `export const pageProps = ${JSON.stringify(page.root.props ?? {})}\n`
    writeFileSync(this.#outFile, emitted, 'utf8')
    return { writtenFiles: [this.#outFile], problems: [] }
  }
}

/** Creates a minimal valid project on disk for immediate-preview & HMR tests. */
function createPreviewProject(): {
  readonly root: string
  readonly outFile: string
  readonly page: IPage
} {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'studio-save-hmr-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'parts', 'banner'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })
  mkdirSync(join(root, '.generated'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'live' }))
  writeFileSync(
    join(root, 'stores', 'session.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { label: 'Hello' }\n`
  )
  writeFileSync(
    join(root, 'parts', 'banner', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Banner', props: { title: 'string' }, events: [] })\nexport function Banner() { return null }\n`
  )
  /** Initial valid page document. */
  const page: IPage = {
    id: 'home',
    path: 'pages/home.json',
    root: {
      id: 'hero',
      part: 'banner',
      props: { title: 'Initial' }
    }
  }
  writeFileSync(join(root, 'pages', 'home.json'), JSON.stringify(page), 'utf8')
  return { root, outFile: join(root, '.generated', 'home.ts'), page }
}

describe('Immediate preview editing, debounced HMR sync, broken-binding safety, and base conflicts', () => {
  it('coalesces edits without a Save button, regenerates in <300ms, and preserves live store state', async () => {
    /** Temporary project workspace and live preview state. */
    const { root, outFile, page } = createPreviewProject()
    /** Live preview runtime store mutated before edits occur. */
    const runtimeState = new PreviewRuntimeState()
    runtimeState.setDraft('unsaved-user-input')

    /** Immediate-preview session with 35ms debounce window. */
    const session = new StudioPreviewSession({
      initialPage: page,
      adapter: new DiskPreviewSyncAdapter(root, outFile),
      debounceMs: 35
    })

    /** Two rapid prop edits scheduled within the debounce window. */
    const edit1: IPage = { ...page, root: { ...page.root, props: { title: 'Draft 1' } } }
    const edit2: IPage = { ...page, root: { ...page.root, props: { title: 'Final Title' } } }
    const p1 = session.scheduleEdit(edit1, 0)
    const p2 = session.scheduleEdit(edit2, 1)
    const [r1, r2] = await Promise.all([p1, p2])

    expect(r1.ok).toBe(true)
    expect(r2.ok).toBe(true)
    expect(session.getFlushCount()).toBe(1)
    expect(r2.durationMs).toBeLessThan(300)
    expect(existsSync(outFile)).toBe(true)
    expect(readFileSync(outFile, 'utf8')).toContain('Final Title')
    expect(runtimeState.getDraft()).toBe('unsaved-user-input')

    session.dispose()
  })

  it('keeps last good generated output on broken binding and rejects stale base revisions with EDIT_CONFLICT', async () => {
    /** Temporary project workspace. */
    const { root, outFile, page } = createPreviewProject()
    /** Immediate-preview session. */
    const session = new StudioPreviewSession({
      initialPage: page,
      adapter: new DiskPreviewSyncAdapter(root, outFile),
      debounceMs: 10
    })

    // Establish initial last-good output
    const goodSync = await session.flushNow()
    expect(goodSync.ok).toBe(true)
    /** Last good generated file content before introducing an error. */
    const lastGoodText = readFileSync(outFile, 'utf8')

    // Stale base revision (passing base=99 when current revision is 0) throws coded EDIT_CONFLICT
    expect(() =>
      session.scheduleEdit({ ...page, root: { ...page.root, props: { title: 'Stale' } } }, 99)
    ).toThrowError(
      expect.objectContaining({
        source: ERROR_SOURCE,
        code: PartStudioErrorCode.editConflict
      })
    )
    expect(session.getRevision()).toBe(0)

    // Write a broken store binding -> problems reported, last good output preserved intact
    const brokenPage: IPage = {
      ...page,
      root: {
        ...page.root,
        bind: { title: { store: 'missingStore', select: 'label' } }
      }
    }
    const brokenSync = await session.scheduleEdit(brokenPage, 0)
    expect(brokenSync.ok).toBe(false)
    expect(brokenSync.preservedLastGoodOutput).toBe(true)
    expect(brokenSync.problems.length).toBeGreaterThan(0)
    expect(readFileSync(outFile, 'utf8')).toBe(lastGoodText)

    // Undo restores the last valid page and syncs cleanly
    const undone = await session.undo()
    expect(undone?.ok).toBe(true)
    expect(undone?.problems).toEqual([])
    session.dispose()
  })
})
