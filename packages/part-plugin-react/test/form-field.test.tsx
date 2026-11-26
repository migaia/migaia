/** Acceptance test for accessible form-field contracts across built-in+Valibot and RHF+Zod. */
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  cleanupTemps,
  launchProjectInBrowser,
  makeTempProject,
  writeFile
} from './helpers/browser-harness.ts'
import { REPO_ROOT } from './helpers/vite-aliases.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

/** Seeds a "New product" form project for either built-in+Valibot or `form-rhf`+Zod. */
function seedProductFormProject(root: string, mode: 'builtin-valibot' | 'rhf-zod'): void {
  writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: mode }))

  if (mode === 'rhf-zod') {
    const rhfPluginDir = join(REPO_ROOT, 'packages/part-plugin-form-rhf')
    writeFile(
      root,
      'part.config.ts',
      `export default { plugins: [${JSON.stringify(rhfPluginDir)}] }\n`
    )
  }

  writeFile(
    root,
    'stores/result.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { submitted: '' }
export default defineStore({ initial: 'initial' })
`
  )

  const modelSource =
    mode === 'rhf-zod'
      ? `import { defineModel } from '@migaia/part-host'
import { z } from 'zod'
export const schema = z.object({
  title: z.string().min(1, 'Zod: title required'),
  kind: z.enum(['physical', 'digital']),
  weight: z.string().optional(),
  downloadUrl: z.string().optional()
})
export default defineModel({
  schema: 'schema',
  fields: {
    title: { type: 'string', required: true },
    kind: { type: 'enum', options: ['physical', 'digital'], default: 'physical' },
    weight: { type: 'string', default: '2kg' },
    downloadUrl: { type: 'string', default: 'https://cdn.example/app.zip' }
  }
})
`
      : `import { defineModel } from '@migaia/part-host'
import * as v from 'valibot'
export const schema = v.object({
  title: v.pipe(v.string(), v.minLength(1, 'Valibot: title required')),
  kind: v.picklist(['physical', 'digital']),
  weight: v.optional(v.string()),
  downloadUrl: v.optional(v.string())
})
export default defineModel({
  schema: 'schema',
  fields: {
    title: { type: 'string', required: true },
    kind: { type: 'enum', options: ['physical', 'digital'], default: 'physical' },
    weight: { type: 'string', default: '2kg' },
    downloadUrl: { type: 'string', default: 'https://cdn.example/app.zip' }
  }
})
`
  writeFile(root, 'models/product.ts', modelSource)

  writeFile(
    root,
    'parts/product-form.tsx',
    `import { definePart } from '@migaia/part-host'
export function ProductForm({
  attrs,
  children,
  onSubmit
}: {
  attrs?: Record<string, unknown>
  children?: any
  onSubmit?: () => void
}) {
  return (
    <form
      {...attrs}
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit?.()
      }}
    >
      {children}
    </form>
  )
}
export default definePart({ component: 'ProductForm', container: true, marker: 'attrs', props: {}, events: ['submit'] })
`
  )
  writeFile(
    root,
    'parts/text-field.tsx',
    `import { definePart } from '@migaia/part-host'
export function TextField({
  name,
  value,
  error,
  errorId,
  attrs,
  onChange,
  onBlur
}: {
  name?: string
  value?: string
  error?: string
  errorId?: string
  attrs?: Record<string, unknown>
  onChange?: (v: string) => void
  onBlur?: () => void
}) {
  return (
    <div>
      <input
        {...attrs}
        data-field={name}
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
        onBlur={() => onBlur?.()}
      />
      {error ? <span id={errorId} data-err={name}>{error}</span> : null}
    </div>
  )
}
export default definePart({
  component: 'TextField',
  marker: 'attrs',
  props: {
    name: 'string',
    value: 'string',
    error: 'string',
    errorId: 'string'
  },
  events: ['change', 'blur']
})
`
  )
  writeFile(
    root,
    'parts/kind-select.tsx',
    `import { definePart } from '@migaia/part-host'
export function KindSelect({
  value,
  attrs,
  onChange
}: {
  value?: string
  attrs?: Record<string, unknown>
  onChange?: (v: string) => void
}) {
  return (
    <select {...attrs} data-field="kind" value={value ?? 'physical'} onChange={(e) => onChange?.(e.target.value)}>
      <option value="physical">physical</option>
      <option value="digital">digital</option>
    </select>
  )
}
export default definePart({
  component: 'KindSelect',
  marker: 'attrs',
  props: { value: 'string' },
  events: ['change']
})
`
  )
  writeFile(
    root,
    'parts/form-footer.tsx',
    `import { definePart } from '@migaia/part-host'
export function FormFooter({
  announcement,
  submitBlocked,
  submitted,
  onSubmit
}: {
  announcement?: string
  submitBlocked?: boolean
  submitted?: unknown
  onSubmit?: () => void
}) {
  return (
    <div>
      {announcement ? <div id="summary" role="alert">{announcement}</div> : null}
      <button id="submit-btn" type="button" aria-disabled={submitBlocked ? 'true' : undefined} onClick={onSubmit}>
        Create
      </button>
      <pre id="submitted">{submitted ? JSON.stringify(submitted) : ''}</pre>
    </div>
  )
}
export default definePart({
  component: 'FormFooter',
  props: { announcement: 'string', submitBlocked: 'boolean', submitted: 'any' },
  events: ['submit']
})
`
  )

  const formSpec =
    mode === 'rhf-zod'
      ? {
          model: 'product',
          engine: 'rhf',
          discriminator: 'kind',
          branches: { physical: ['weight'], digital: ['downloadUrl'] }
        }
      : {
          model: 'product',
          discriminator: 'kind',
          branches: { physical: ['weight'], digital: ['downloadUrl'] }
        }

  const formSpecJson = JSON.stringify(formSpec)
  writeFile(
    root,
    'pages/home.json',
    `{
  "id": "home",
  "route": "/",
  "root": {
    "id": "newProductForm",
    "part": "product-form",
    "form": ${formSpecJson},
    "children": [
      {
        "id": "fTitle",
        "part": "text-field",
        "field": "title",
        "props": { "name": "title" },
        "bind": {
          "error": { "$field": "title", "select": "error" },
          "errorId": { "$field": "title", "select": "errorId" }
        }
      },
      { "id": "fKind", "part": "kind-select", "field": "kind" },
      {
        "id": "fWeight",
        "part": "text-field",
        "field": "weight",
        "props": { "name": "weight" },
        "when": { "$eq": [{ "$field": "kind" }, "physical"] }
      },
      {
        "id": "fDownload",
        "part": "text-field",
        "field": "downloadUrl",
        "props": { "name": "downloadUrl" },
        "when": { "$eq": [{ "$field": "kind" }, "digital"] }
      },
      {
        "id": "footer",
        "part": "form-footer",
        "bind": {
          "announcement": { "$form": "announcement" },
          "submitBlocked": { "$form": "submitBlocked" },
          "submitted": { "store": "result", "select": "submitted" }
        },
        "on": {
          "submit": {
            "steps": [
              {
                "submitForm": true,
                "then": [
                  {
                    "when": { "$result": "ok" },
                    "set": { "store": "result", "select": "submitted" },
                    "value": { "$result": "values" }
                  }
                ]
              }
            ]
          }
        }
      }
    ]
  }
}
`
  )
}

/** Runs the full accessibility, schema-message, and branch-pruning check for one engine mode. */
async function verifyProductFormMode(
  mode: 'builtin-valibot' | 'rhf-zod',
  expectedMessage: string
): Promise<void> {
  const root = makeTempProject(temps, `part-form-field-${mode}-`)
  seedProductFormProject(root, mode)

  const session = await launchProjectInBrowser(
    root,
    `import { createRoot } from 'react-dom/client'
import { Page_home } from './.gen/pages/home.tsx'
createRoot(document.getElementById('root')!).render(<Page_home />)
`
  )

  try {
    const { page, errors } = session

    // 1. Empty submit focuses first error control, sets aria-describedby -> error element, role="alert" summary, aria-disabled="true".
    await page.click('#submit-btn')
    await page.waitForSelector('[data-err="title"]')

    const errText = await page.textContent('[data-err="title"]')
    expect(errText).toContain(expectedMessage)

    const a11y = await page.evaluate(() => {
      const input = document.querySelector('input[data-field="title"]') as HTMLInputElement | null
      const describedBy = input?.getAttribute('aria-describedby') ?? ''
      const errEl = describedBy ? document.getElementById(describedBy) : null
      const summary = document.querySelector('#summary[role="alert"]')
      const submitBtn = document.querySelector('#submit-btn')
      return {
        focusedId: document.activeElement?.id ?? '',
        inputId: input?.id ?? '',
        describedByMatchesErr: errEl !== null && (errEl.textContent ?? '').length > 0,
        hasAlertSummary: summary !== null && (summary.textContent ?? '').length > 0,
        submitAriaDisabled: submitBtn?.getAttribute('aria-disabled') ?? ''
      }
    })

    expect(a11y.inputId.length).toBeGreaterThan(0)
    expect(a11y.focusedId).toBe(a11y.inputId)
    expect(a11y.describedByMatchesErr).toBe(true)
    expect(a11y.hasAlertSummary).toBe(true)
    expect(a11y.submitAriaDisabled).toBe('true')

    // 2. Switch product type branch physical -> digital, fill title, submit -> inactive `weight` field is dropped.
    await page.fill('input[data-field="title"]', 'E-Book')
    await page.selectOption('select[data-field="kind"]', 'digital')
    await page.waitForSelector('input[data-field="downloadUrl"]')
    await page.click('#submit-btn')
    await page.waitForFunction(
      () => (document.querySelector('#submitted')?.textContent ?? '').length > 0
    )

    const submitted = JSON.parse((await page.textContent('#submitted')) ?? '{}') as Record<
      string,
      unknown
    >
    expect(submitted.title).toBe('E-Book')
    expect(submitted.kind).toBe('digital')
    expect(submitted.downloadUrl).toBe('https://cdn.example/app.zip')
    expect('weight' in submitted).toBe(false)
    expect(errors).toEqual([])
  } finally {
    await session.close()
  }
}

describe('accessible form-field contract across Valibot (built-in) and Zod (RHF)', () => {
  it('enforces focus, aria-describedby, alert summary, aria-disabled, and branch pruning on built-in + Valibot', async () => {
    await verifyProductFormMode('builtin-valibot', 'Valibot: title required')
  }, 45_000)

  it('enforces focus, aria-describedby, alert summary, aria-disabled, and branch pruning on RHF + Zod', async () => {
    await verifyProductFormMode('rhf-zod', 'Zod: title required')
  }, 45_000)
})
