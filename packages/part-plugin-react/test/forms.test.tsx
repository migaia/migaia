/** Acceptance test for form two-way binding, model submit validation, and dirty leave prompt. */
import { afterEach, describe, expect, it } from 'vitest'
import {
  cleanupTemps,
  launchProjectInBrowser,
  makeTempProject,
  writeFile
} from './helpers/browser-harness.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

describe('declarative forms, validation, and dirty leave prompt', () => {
  it('binds fields two-way, validates on submit with field errors, and activates beforeunload when dirty', async () => {
    const root = makeTempProject(temps, 'part-forms-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'forms' }))

    writeFile(
      root,
      'stores/submit-log.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { submittedName: '' }
export default defineStore({ initial: 'initial' })
`
    )
    writeFile(
      root,
      'models/profile.ts',
      `import { defineModel } from '@migaia/part-host'
export default defineModel({
  fields: {
    name: { type: 'string', required: true, min: 3, label: 'Name' }
  }
})
`
    )
    writeFile(
      root,
      'parts/form-box.tsx',
      `import { definePart } from '@migaia/part-host'
export function FormBox({ id, children, onSubmit }: { id?: string; children?: any; onSubmit?: () => void }) {
  return (
    <form
      id={id}
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit?.()
      }}
    >
      {children}
    </form>
  )
}
export default definePart({ component: 'FormBox', container: true, props: { id: 'string' }, events: ['submit'] })
`
    )
    writeFile(
      root,
      'parts/field-input.tsx',
      `import { definePart } from '@migaia/part-host'
export function FieldInput({
  value,
  error,
  errorId,
  attrs,
  onChange,
  onBlur
}: {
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
        data-testid="name-input"
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
        onBlur={() => onBlur?.()}
      />
      {error ? <span id={errorId} role="alert" data-testid="name-error">{error}</span> : null}
    </div>
  )
}
export default definePart({
  component: 'FieldInput',
  marker: 'attrs',
  props: { value: 'string', error: 'string', errorId: 'string' },
  events: ['change', 'blur']
})
`
    )
    writeFile(
      root,
      'parts/submit-btn.tsx',
      `import { definePart } from '@migaia/part-host'
export function SubmitBtn({
  label,
  submitted,
  onSubmit
}: {
  label?: string
  submitted?: unknown
  onSubmit?: () => void
}) {
  return (
    <div>
      <button id="submit-btn" type="button" onClick={onSubmit}>{label}</button>
      <span id="submitted">{submitted ? JSON.stringify(submitted) : ''}</span>
    </div>
  )
}
export default definePart({
  component: 'SubmitBtn',
  props: { label: 'string', submitted: 'any' },
  events: ['submit']
})
`
    )
    writeFile(
      root,
      'pages/home.json',
      `{
  "id": "home",
  "route": "/",
  "root": {
    "id": "profileForm",
    "part": "form-box",
    "form": { "model": "profile", "leavePrompt": true },
    "children": [
      {
        "id": "nameField",
        "part": "field-input",
        "field": "name",
        "bind": {
          "error": { "$field": "name", "select": "error" },
          "errorId": { "$field": "name", "select": "errorId" }
        }
      },
      {
        "id": "submitBtn",
        "part": "submit-btn",
        "props": { "label": "Save" },
        "bind": { "submitted": { "store": "submit-log", "select": "submittedName" } },
        "on": {
          "submit": {
            "steps": [
              {
                "submitForm": true,
                "then": [
                  {
                    "when": { "$result": "ok" },
                    "set": { "store": "submit-log", "select": "submittedName" },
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

    const session = await launchProjectInBrowser(
      root,
      `import { createRoot } from 'react-dom/client'
import { Page_home } from './.gen/pages/home.tsx'
createRoot(document.getElementById('root')!).render(<Page_home />)
`
    )

    try {
      const { page, errors } = session

      // 1. Clean form does NOT trigger beforeunload prevention.
      const preventedWhenClean = await page.evaluate(() => {
        const ev = new Event('beforeunload', { cancelable: true })
        window.dispatchEvent(ev)
        return ev.defaultPrevented
      })
      expect(preventedWhenClean).toBe(false)

      // 2. Empty submit fails validation and shows field error.
      await page.click('#submit-btn')
      await page.waitForSelector('[data-testid="name-error"]')
      expect(await page.textContent('#submitted')).toBe('')

      // 3. Typing makes form dirty -> beforeunload preventDefault activates.
      await page.fill('[data-testid="name-input"]', 'Alice')
      expect(await page.inputValue('[data-testid="name-input"]')).toBe('Alice')

      const preventedWhenDirty = await page.evaluate(() => {
        const ev = new Event('beforeunload', { cancelable: true })
        window.dispatchEvent(ev)
        return ev.defaultPrevented
      })
      expect(preventedWhenDirty).toBe(true)

      // 4. Valid submit clears error and commits submitted values.
      await page.click('#submit-btn')
      await page.waitForFunction(
        () => (document.querySelector('#submitted')?.textContent ?? '').length > 0
      )
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 45_000)
})
