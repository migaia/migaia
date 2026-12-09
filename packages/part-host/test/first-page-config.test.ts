/**
 * A project created with no files (no preset) takes its first page from the editor or an agent. The
 * page's root is a `shadcn:stack`, so the project also gets the starter `part.config.ts` with the
 * starter plugins; without it the new page names a part no plugin provides. A project that already
 * has a config keeps it untouched.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildDefineTemplate,
  checkProject,
  createUnit,
  scanProject,
  STARTER_PLUGINS,
  UNIT_KIND_TO_FOLDER
} from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Empty project root. */
function emptyProject(): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'first-page-config-'))
  roots.push(root)
  return root
}

describe('first page of an empty project', () => {
  it('writes the starter config with the page, so the page checks clean', async () => {
    /** Project root. */
    const root = emptyProject()
    /** Create result. */
    const created = createUnit(root, { kind: 'page', id: 'home', config: { route: '/' } })
    expect(created.files).toEqual([join(root, 'pages/home.json'), join(root, 'part.config.ts')])
    /** Written config source. */
    const config = readFileSync(join(root, 'part.config.ts'), 'utf8')
    for (const plugin of STARTER_PLUGINS) expect(config).toContain(`'${plugin}'`)
    /** Scanned project. */
    const project = await scanProject(root)
    expect(checkProject(project).filter((finding) => finding.level === 'error')).toEqual([])
  })

  it('leaves an existing config untouched', () => {
    /** Project root. */
    const root = emptyProject()
    /** Existing config source. */
    const source = "export default { plugins: ['shadcn'] }\n"
    writeFileSync(join(root, 'part.config.ts'), source)
    /** Create result. */
    const created = createUnit(root, { kind: 'page', id: 'home' })
    expect(created.files).toEqual([join(root, 'pages/home.json')])
    expect(readFileSync(join(root, 'part.config.ts'), 'utf8')).toBe(source)
    expect(existsSync(join(root, 'pages/home.json'))).toBe(true)
  })
})

describe('new unit templates in a starter project', () => {
  it('each kind checks clean, naming no store the project lacks', async () => {
    /** Project root holding the starter config and one page. */
    const root = emptyProject()
    createUnit(root, { kind: 'page', id: 'home', config: { route: '/' } })
    /** Kinds the editor's create form offers with a template. */
    const kinds = ['model', 'store', 'derive', 'context', 'resource', 'effect', 'hook', 'helper']
    for (const kind of kinds) {
      /** Folder of this kind. */
      const folder = join(root, UNIT_KIND_TO_FOLDER[kind] ?? kind)
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, `sample-${kind}.ts`), buildDefineTemplate(kind, `sample-${kind}`))
    }
    /** Error findings of the project. */
    const errors = checkProject(await scanProject(root)).filter((f) => f.level === 'error')
    expect(errors.map((f) => `${f.path}: ${f.message}`)).toEqual([])
  })
})
