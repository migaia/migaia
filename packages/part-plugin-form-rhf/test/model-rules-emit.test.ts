/**
 * A page form on the `rhf` engine hands the controller the model config, its field and form
 * validator exports and, in a project with message catalogs, the app's i18n runtime, so the
 * declarative rules run and their messages follow the page language.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  generate,
  registerPlugin,
  scanProject,
  type IMutablePluginRegistry
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import formRhfPlugin from '../src/plugin.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Writes a project whose page form uses the rhf engine on a declarative model. */
function writeProject(): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'rhf-model-rules-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'rhf' }),
    'messages/console.ts': `import { defineMessages } from '@migaia/part-host'
export const catalogs = { en: { slug: 'Lowercase only' }, zh: { slug: '只能小写' } }
export default defineMessages({ defaultLocale: 'en', catalogs: 'catalogs' })
`,
    'models/project.ts': `import { defineModel } from '@migaia/part-host'
export function checkId(value: unknown) { return value === 'admin' ? 'reserved' : undefined }
export function checkForm() { return undefined }
export default defineModel({
  validate: 'checkForm',
  fields: { id: { type: 'string', required: true, pattern: '^[a-z]+$', message: 'console:slug', validator: 'checkId' } }
})
`,
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Box', props: {}, events: [], container: true })
export function Box() { return null }
`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'form-root', part: 'box', form: { model: 'project', engine: 'rhf' } }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

describe('rhf form codegen', () => {
  it('passes the model, its validators and the i18n runtime to the controller', async () => {
    /** Project root. */
    const root = writeProject()
    const project = await scanProject(root)
    registerPlugin(project.pluginRegistry as IMutablePluginRegistry, formRhfPlugin)
    /** Output directory. */
    const outDir = join(root, '.generated')
    generate(project, buildGraph(project), { outDir, dev: true }, reactTarget)
    /** Generated page module. */
    const page = readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
    /** Controller call. */
    const call = page.slice(page.indexOf('useRhfFormController<'))
    expect(call).toMatch(/\bmodel: model_project\b/)
    expect(call).toMatch(/\bi18n\b/)
    expect(call).toMatch(/fieldValidators: \{ "id": \w+ \}/)
    expect(call).toMatch(/formValidator: \w+/)
    expect(page).toMatch(/import \{[^}]*\bmodel_project\b[^}]*\} from ['"]\.\.\/wiring\.ts['"]/)
  })
})
