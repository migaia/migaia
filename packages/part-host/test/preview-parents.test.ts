/**
 * A part that only renders inside another part (a dialog title inside a dialog) names those
 * ancestors in `editor.preview.parents`, outermost first, so a preview can mount it. The project
 * check accepts ancestors that resolve to parts and reports one that does not, at the part's
 * address.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, scanProject, type IProject } from '../src/index.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes `text` to `rel` under `root`. */
function put(root: string, rel: string, text: string): void {
  mkdirSync(join(root, rel, '..'), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Scans a project with a `shell` container and a `title` part whose preview names `parent`. */
async function projectWithParent(parent: string): Promise<IProject> {
  /** Project folder. */
  const root = mkdtempSync(join(tmpdir(), 'preview-parents-'))
  temps.push(root)
  put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'pp' }))
  put(
    root,
    'parts/shell/index.tsx',
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Shell', props: { open: 'boolean' }, events: [], container: true })\nexport function Shell(props: any) { return props.children ?? null }\n`
  )
  put(
    root,
    'parts/title/index.tsx',
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Title', props: { text: 'string' }, events: [], editor: { preview: { parents: [{ part: ${JSON.stringify(parent)}, props: { open: true } }] } } })\nexport function Title(props: any) { return props.text ?? null }\n`
  )
  return scanProject(root)
}

/** Codes of error findings addressed to `part:title`. */
function titleErrors(project: IProject): (string | undefined)[] {
  return checkProject(project)
    .filter((finding) => finding.level === 'error' && finding.address === 'part:title')
    .map((finding) => finding.code)
}

describe('preview parents', () => {
  it('accepts an ancestor that resolves to a part', async () => {
    expect(titleErrors(await projectWithParent('shell'))).toEqual([])
  })

  it('reports an ancestor that names no part', async () => {
    expect(titleErrors(await projectWithParent('frame'))).toEqual(['PREVIEW_PARENT_UNKNOWN'])
  })

  it('reports an ancestor that names several parts as ambiguous, with the candidates', async () => {
    /** Project whose `dup` reference resolves to two library parts. */
    const project = await projectWithParent('dup')
    /** Shell and title units standing in as the two candidates. */
    const candidates = [...project.units.values()].filter((unit) => unit.kind === 'part')
    ;(project.partIndex.libraries as Map<string, unknown>).set('dup', candidates)
    /** Error findings addressed to the title part. */
    const errors = checkProject(project).filter(
      (finding) => finding.level === 'error' && finding.address === 'part:title'
    )
    expect(errors.map((finding) => finding.code)).toEqual(['AMBIGUOUS_UNIT_ID'])
    expect(errors[0]?.message).toContain(candidates[0]?.id ?? '')
    expect(errors[0]?.message).not.toContain('which is not a part')
  })
})
