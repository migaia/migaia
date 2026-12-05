/**
 * Generated store state types: a field whose initial value is `null` holds a value later (a
 * selection, a pending confirmation), so its type is `unknown`, not the type `null` that no later
 * value could be assigned to.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { generateProjectTypes, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

it('types a field with a null initial value as unknown', async () => {
  /** Fresh project root with one store. */
  const root = mkdtempSync(join(tmpdir(), 'part-host-null-store-'))
  roots.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'app' }))
  writeFileSync(
    join(root, 'stores/picker.ts'),
    "import { defineStore } from '@migaia/part-host'\nexport const initial = { open: false, picked: null }\nexport default defineStore({ scope: 'app', initial: 'initial' })\n"
  )
  /** Generated project types. */
  const dts = generateProjectTypes(await scanProject(root))
  expect(dts).toContain(
    'export type IProjectStoreState_picker = { readonly "open": boolean; readonly "picked": unknown }'
  )
})
