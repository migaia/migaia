/**
 * A page form built on the built-in form controller hands the app's i18n runtime to the controller,
 * so the built-in field rule messages follow the page language and a label that is a message key is
 * shown as its text.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import { cleanupTemps, makeTempProject, writeFile } from './helpers/browser-harness.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

describe('form rule language', () => {
  it('passes the i18n runtime to the built-in form controller', async () => {
    const root = makeTempProject(temps, 'part-form-rule-language-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'form-language' }))
    writeFile(
      root,
      'messages/common.ts',
      `import { defineMessages } from '@migaia/part-host'
export const catalogs = { en: { customer: 'Customer' }, zh: { customer: '客户' } }
export default defineMessages({ defaultLocale: 'en', catalogs: 'catalogs' })
`
    )
    writeFile(
      root,
      'models/order.ts',
      `import { defineModel } from '@migaia/part-host'
export default defineModel({ fields: { customer: { type: 'string', required: true, label: 'customer' } } })
`
    )
    writeFile(
      root,
      'parts/box.tsx',
      `import { definePart } from '@migaia/part-host'
export function Box({ children }: { children?: unknown }) { return <div>{children as never}</div> }
export default definePart({ component: 'Box', container: true, props: {}, events: [] })
`
    )
    writeFile(
      root,
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'order-form', part: 'box', form: { model: 'order' } }
      })
    )

    const project = await scanProject(root)
    const outDir = join(root, '.gen')
    generate(project, buildGraph(project), { outDir, dev: true }, reactTarget)
    /** Generated page module. */
    const pageSource = readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
    expect(pageSource).toMatch(/useFormModel\("order", model_order, \{[^}]*\bi18n\b[^}]*\}\)/)
    expect(pageSource).toMatch(/import \{[^}]*\bi18n\b[^}]*\} from ['"]\.\.\/wiring\.ts['"]/)
  })
})
