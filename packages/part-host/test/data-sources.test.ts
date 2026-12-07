/**
 * Typed data sources and the data generators. Unit types are read from source without the
 * TypeScript compiler (annotations, imported aliases, initializers, derive return expressions,
 * resource results behind `Promise`); the source tree adds template items, form fields and form
 * state only inside their scope; `columns-from-source` and `generate-form` write through one tree
 * command and refuse bad input before touching any file.
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  bindingAtPath,
  bindingShape,
  bindingSourceLabel,
  bindingSourceUnits,
  editOptionsFor,
  executeEditCommand,
  listBindingSources,
  projectUnitTypes,
  scanProject,
  shapeFillsProp,
  typeLabel,
  type IBindingSourceGroup,
  type IPageNode
} from '../src/index.ts'

/** Temp project root of the current test. */
let root = ''

/** Writes a project-relative file. */
function put(rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Text of every file below `dir`, keyed by name, to prove a refused edit wrote nothing. */
function snapshot(dir: string): Record<string, string> {
  /** File texts by name. */
  const out: Record<string, string> = {}
  for (const name of readdirSync(join(root, dir)))
    out[name] = readFileSync(join(root, dir, name), 'utf8')
  return out
}

/** Root node of `pages/home.json`. */
function home(): IPageNode {
  return (JSON.parse(readFileSync(join(root, 'pages/home.json'), 'utf8')) as { root: IPageNode })
    .root
}

/** Runs one edit with the options `editOptionsFor` builds. */
async function run(command: string, payload: Record<string, unknown>): Promise<unknown> {
  return executeEditCommand(root, command, payload, await editOptionsFor(root, command, payload))
}

/** Runs one edit and returns the thrown error. */
async function failure(command: string, payload: Record<string, unknown>): Promise<Error> {
  try {
    await run(command, payload)
  } catch (error) {
    return error as Error
  }
  throw new Error('edit unexpectedly succeeded')
}

/** Source groups of node `nodeId` on the home page. */
async function groupsOf(nodeId: string): Promise<readonly IBindingSourceGroup[] | undefined> {
  /** Scanned project. */
  const project = await scanProject(root)
  return listBindingSources({
    units: bindingSourceUnits(project),
    unitTypes: projectUnitTypes(project),
    page: project.pages.find((p) => p.id === 'home') as { root: IPageNode },
    nodeId
  })
}

/** Label and type of every entry of `groups`, children included. */
function typesOf(groups: readonly IBindingSourceGroup[]): Record<string, string> {
  /** Types by label. */
  const out: Record<string, string> = {}
  /** Entries still to visit. */
  const stack = groups.flatMap((g) => g.entries)
  while (stack.length > 0) {
    /** Entry being visited. */
    const entry = stack.pop() as (typeof stack)[number]
    out[entry.label] = entry.type
    for (const child of entry.children ?? []) stack.push(child)
  }
  return out
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'part-data-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'data' }))
  put(
    'types.ts',
    `export type IRow = { id: string; qty: number; kind: 'a' | 'b'; tags: string[] }\n`
  )
  put(
    'stores/rows.ts',
    `import { defineStore } from '@migaia/part-host'
import type { IRow } from '../types.ts'
export default defineStore({ initial: 'initial' })
export const initial: { items: IRow[]; busy: boolean } = { items: [], busy: false }
`
  )
  put(
    'stores/prefs.ts',
    `import { defineStore } from '@migaia/part-host'
export default defineStore({ initial: 'initial' })
export const initial = { theme: 'dark', size: 3 }
`
  )
  put(
    'derives/row-stats.ts',
    `import { defineDerive } from '@migaia/part-host'
import type { IRow } from '../types.ts'
export default defineDerive({ from: ['rows'], compute: 'rowStats' })
export function rowStats(s: { rows: { items: IRow[] } }) {
  return { count: s.rows.items.length, empty: s.rows.items.length === 0, first: s.rows.items[0] }
}
`
  )
  put(
    'resources/row-api.ts',
    `import { defineResource } from '@migaia/part-host'
import type { IRow } from '../types.ts'
export default defineResource({ operations: { list: 'listRows' }, reads: ['list'] })
export async function listRows(): Promise<IRow[]> { return [] }
`
  )
  put(
    'models/draft.ts',
    `import { defineModel } from '@migaia/part-host'
export default defineModel({ fields: {
  name: { type: 'string', label: 'draft.name', required: true },
  qty: { type: 'number' },
  done: { type: 'boolean' },
  due: { type: 'date' },
  tags: { type: 'array' },
  plan: { type: 'enum', options: ['free', 'pro'] }
} })
`
  )
  put(
    'effects/save.ts',
    `import { defineEffect } from '@migaia/part-host'
export default defineEffect({ run: 'save', writes: [] })
export async function save() {}
`
  )
  put(
    'messages/common.ts',
    `import { defineMessages } from '@migaia/part-host'
export const commonMessages = { en: { 'draft.name': 'Name' }, zh: { 'draft.name': '名称' } } as const
export default defineMessages({ defaultLocale: 'en', catalogs: 'commonMessages' })
`
  )
  put(
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/rows/:rowId',
      root: {
        id: 'root',
        part: 'shadcn:stack',
        children: [
          { id: 'caption', part: 'shadcn:text' },
          {
            id: 'grid',
            part: 'data-table',
            props: { columns: [] },
            bind: { source: { resource: 'row-api.list' } }
          },
          {
            id: 'counted',
            part: 'data-table',
            props: { columns: [] },
            bind: { rows: { derive: 'row-stats', select: 'count' } }
          },
          {
            id: 'list',
            part: 'shadcn:stack',
            template: { rows: { store: 'rows', select: 'items' }, itemKey: 'id' },
            children: [{ id: 'cell', part: 'shadcn:text' }]
          }
        ]
      }
    })
  )
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('type shapes', () => {
  it('labels and matches shapes against prop types', () => {
    expect(typeLabel({ kind: 'array', item: { kind: 'object', fields: {}, name: 'IRow' } })).toBe(
      'IRow[]'
    )
    expect(typeLabel({ kind: 'object', fields: {} })).toBe('{…}')
    expect(shapeFillsProp({ kind: 'union', text: "'a'" }, 'string')).toBe(true)
    expect(shapeFillsProp({ kind: 'boolean' }, 'string')).toBe(false)
    expect(shapeFillsProp({ kind: 'number' }, 'boolean')).toBe(false)
    expect(shapeFillsProp({ kind: 'array', item: { kind: 'string' } }, 'array')).toBe(true)
    expect(shapeFillsProp({ kind: 'unknown' }, 'number')).toBe(true)
  })
})

describe('unit types', () => {
  it('reads stores, derives, resources and models without the compiler', async () => {
    /** Unit shapes by key. */
    const types = projectUnitTypes(await scanProject(root))
    expect(typeLabel(types['store:rows'] as never)).toBe('{…}')
    /** Every typed source the caption can bind to. */
    const labels = typesOf((await groupsOf('caption')) ?? [])
    expect(labels['store:rows.items']).toBe('IRow[]')
    expect(labels['store:rows.busy']).toBe('boolean')
    expect(labels['store:prefs.theme']).toBe('string')
    expect(labels['store:prefs.size']).toBe('number')
    expect(labels['derive:row-stats.count']).toBe('number')
    expect(labels['derive:row-stats.empty']).toBe('boolean')
    expect(labels['resource:row-api.list']).toBe('IRow[]')
    expect(labels['resource:row-api.list[].kind']).toBe("'a' | 'b'")
    expect(labels['resource:row-api.list[].tags']).toBe('string[]')
    expect(labels['$t:draft.name']).toBe('string')
    expect(types['model:draft']).toMatchObject({
      kind: 'object',
      fields: { due: { kind: 'string' }, qty: { kind: 'number' } }
    })
  })
})

describe('unit types of broken sources', () => {
  it('reads an alias imported in a circle as unknown', async () => {
    put('loop-a.ts', `import type { ILoop } from './loop-b.ts'\nexport type { ILoop }\n`)
    put('loop-b.ts', `import type { ILoop } from './loop-a.ts'\nexport type { ILoop }\n`)
    put(
      'stores/looped.ts',
      `import { defineStore } from '@migaia/part-host'
import type { ILoop } from '../loop-a.ts'
export default defineStore({ initial: 'initial' })
export const initial: { value: ILoop } = { value: 0 as never }
`
    )
    expect(projectUnitTypes(await scanProject(root))['store:looped']).toEqual({
      kind: 'object',
      fields: { value: { kind: 'unknown' } }
    })
  })
})

describe('source scope', () => {
  it('adds route params and template items only inside their scope', async () => {
    /** Groups inside the template. */
    const inside = (await groupsOf('cell')) ?? []
    expect(inside.map((g) => g.kind)).toContain('item')
    expect(typesOf(inside)['$item:qty']).toBe('number')
    expect(typesOf(inside)['$route:rowId']).toBe('string')
    expect(((await groupsOf('caption')) ?? []).map((g) => g.kind)).not.toContain('item')
    expect(await groupsOf('missing')).toBeUndefined()
  })
})

describe('source fit and labels', () => {
  it('marks entries that cannot fill the prop the picker writes', async () => {
    /** Scanned project. */
    const project = await scanProject(root)
    /** Groups for a string prop. */
    const groups =
      listBindingSources({
        units: bindingSourceUnits(project),
        unitTypes: projectUnitTypes(project),
        page: project.pages.find((p) => p.id === 'home') as { root: IPageNode },
        nodeId: 'caption',
        accepts: 'string'
      }) ?? []
    /** Fit of each bindable entry by label. */
    const fits: Record<string, boolean | undefined> = {}
    /** Entries still to visit. */
    const stack = groups.flatMap((g) => g.entries)
    while (stack.length > 0) {
      /** Entry being visited. */
      const entry = stack.pop() as (typeof stack)[number]
      fits[entry.label] = entry.fits
      for (const child of entry.children ?? []) stack.push(child)
    }
    expect(fits['store:prefs.theme']).toBe(true)
    expect(fits['store:prefs.size']).toBe(true)
    expect(fits['store:rows.busy']).toBe(false)
    expect(fits['store:rows.items']).toBe(false)
    expect(fits['store:rows']).toBeUndefined()
  })

  it('labels a binding canonically and reads a sub-path of a source', () => {
    expect(bindingSourceLabel({ derive: 'row-stats', select: 'count' })).toBe(
      'derive:row-stats.count'
    )
    expect(bindingSourceLabel({ resource: 'row-api.list' })).toBe('resource:row-api.list')
    expect(bindingSourceLabel({ $field: 'qty', select: 'error' })).toBe('$field:qty.error')
    expect(bindingSourceLabel({ $t: 'draft.name' })).toBe('$t:draft.name')
    expect(bindingSourceLabel({ context: 'shop', field: 'currency' })).toBe('context:shop.currency')
    expect(bindingAtPath({ store: 'rows', select: 'items' }, 'length')).toEqual({
      store: 'rows',
      select: 'items.length'
    })
    expect(bindingAtPath({ resource: 'row-api.list' }, 'length')).toEqual({
      resource: 'row-api.list',
      select: 'data.length'
    })
    expect(bindingAtPath({ derive: 'row-stats', select: 'first' }, 'qty')).toEqual({
      derive: 'row-stats',
      select: 'first.qty'
    })
    expect(bindingAtPath({ $item: 'lines' }, 'length')).toBeUndefined()
  })
})

/** Entry of `groups` with canonical label `label`, children included. */
function entryOf(groups: readonly IBindingSourceGroup[], label: string) {
  /** Entries still to visit. */
  const stack = groups.flatMap((g) => g.entries)
  while (stack.length > 0) {
    /** Entry being visited. */
    const entry = stack.pop() as (typeof stack)[number]
    if (entry.label === label) return entry
    for (const child of entry.children ?? []) stack.push(child)
  }
  return undefined
}

describe('resource sources read the snapshot data', () => {
  it('lists an operation as the bare binding when no prop type is given', async () => {
    /** Groups of a plain node. */
    const groups = (await groupsOf('caption')) ?? []
    expect(entryOf(groups, 'resource:row-api.list')?.binding).toEqual({ resource: 'row-api.list' })
    expect(entryOf(groups, 'resource:row-api.list')?.type).toBe('IRow[]')
  })

  it('writes the data of an operation for a prop that takes a value', async () => {
    /** Scanned project. */
    const project = await scanProject(root)
    /** Groups for a list prop. */
    const groups =
      listBindingSources({
        units: bindingSourceUnits(project),
        unitTypes: projectUnitTypes(project),
        page: project.pages.find((p) => p.id === 'home') as { root: IPageNode },
        nodeId: 'caption',
        accepts: 'array'
      }) ?? []
    expect(entryOf(groups, 'resource:row-api.list')?.binding).toEqual({
      resource: 'row-api.list',
      select: 'data'
    })
  })

  it('writes the snapshot itself for a prop that takes a resource', async () => {
    /** Scanned project. */
    const project = await scanProject(root)
    /** Groups for the source prop of a data table. */
    const groups =
      listBindingSources({
        units: bindingSourceUnits(project),
        unitTypes: projectUnitTypes(project),
        page: project.pages.find((p) => p.id === 'home') as { root: IPageNode },
        nodeId: 'grid',
        accepts: 'resource'
      }) ?? []
    expect(entryOf(groups, 'resource:row-api.list')?.binding).toEqual({ resource: 'row-api.list' })
  })

  it('types the data path and the request status of a snapshot, other state fields unknown', () => {
    /** Unit types of the fixture resource. */
    const unitTypes = {
      'resource:row-api': {
        kind: 'object',
        fields: {
          list: { kind: 'array', item: { kind: 'object', fields: { qty: { kind: 'number' } } } }
        }
      }
    } as const
    expect(
      typeLabel(bindingShape({ unitTypes }, { resource: 'row-api.list', select: 'data' }))
    ).toBe('{…}[]')
    expect(typeLabel(bindingShape({ unitTypes }, { resource: 'row-api.list' }))).toBe('{…}[]')
    expect(typeLabel(bindingShape({ unitTypes }, { resource: 'row-api.list.data' }))).toBe('{…}[]')
    expect(
      typeLabel(bindingShape({ unitTypes }, { resource: 'row-api.list', select: 'status' }))
    ).toBe("'loading' | 'ready' | 'error'")
    expect(
      typeLabel(bindingShape({ unitTypes }, { resource: 'row-api.list', select: 'error' }))
    ).toBe('unknown')
  })

  it('labels a data path without the data segment and extends it for a sub-path', () => {
    expect(bindingSourceLabel({ resource: 'row-api.list', select: 'data' })).toBe(
      'resource:row-api.list'
    )
    expect(bindingSourceLabel({ resource: 'row-api.list', select: 'data.length' })).toBe(
      'resource:row-api.list.length'
    )
    expect(bindingSourceLabel({ resource: 'row-api.list', select: 'status' })).toBe(
      'resource:row-api.list.status'
    )
    expect(bindingAtPath({ resource: 'row-api.list', select: 'data' }, 'length')).toEqual({
      resource: 'row-api.list',
      select: 'data.length'
    })
  })
})

describe('columns-from-source', () => {
  it('writes one column per scalar item field with new message headers', async () => {
    /** Edit result. */
    const result = (await run('columns-from-source', { page: 'home', nodeId: 'grid' })) as {
      previousValue: unknown
    }
    expect(result.previousValue).toEqual([])
    /** Written columns. */
    const columns = (home().children ?? []).find((n) => n.id === 'grid')?.props?.columns as {
      field: string
      header: { $t: string }
    }[]
    expect(columns.map((c) => c.field)).toEqual(['id', 'qty', 'kind'])
    /** Messages after the edit. */
    const messages = readFileSync(join(root, 'messages/common.ts'), 'utf8')
    expect(messages).toContain(`"${columns[1]?.header.$t}": "qty"`)
  })

  it('refuses a source without an object item and writes nothing', async () => {
    /** Files before the edit. */
    const before = { ...snapshot('pages'), ...snapshot('messages') }
    /** Refusal. */
    const error = await failure('columns-from-source', { page: 'home', nodeId: 'counted' })
    expect(error).toMatchObject({ code: 'EDIT_INVALID_COMMAND' })
    expect(error.message).toContain('derive "row-stats"')
    expect({ ...snapshot('pages'), ...snapshot('messages') }).toEqual(before)
    expect(await failure('columns-from-source', { page: 'home', nodeId: 'caption' })).toMatchObject(
      { code: 'EDIT_INVALID_COMMAND' }
    )
  })
})

describe('generate-form', () => {
  it('builds one control per field type, skips lists and labels unlabelled fields', async () => {
    /** Edit result. */
    const result = (await run('generate-form', {
      page: 'home',
      parentId: 'root',
      model: 'draft',
      submitEffect: 'save'
    })) as { id: string; skipped: string[]; previousValue: unknown }
    expect(result.skipped).toEqual(['tags'])
    expect(result.previousValue).toBeNull()
    /** The added form node. */
    const form = (home().children ?? []).find((n) => n.id === result.id) as IPageNode
    expect(form.form).toEqual({ model: 'draft' })
    /** Controls by field. */
    const controls = (form.children ?? []).flatMap((g) =>
      (g.children ?? []).filter((n) => n.field !== undefined)
    )
    expect(controls.map((n) => [n.field, n.part, n.props?.type])).toEqual([
      ['name', 'shadcn:input', undefined],
      ['qty', 'shadcn:input', 'number'],
      ['done', 'shadcn:switch', undefined],
      ['due', 'shadcn:input', 'date'],
      ['plan', 'shadcn:select', undefined]
    ])
    // The enum control is a select: a trigger, then one item per option whose text is a message.
    /** Select of the plan field. */
    const select = controls[4] as IPageNode
    expect(select.children?.map((n) => n.part)).toEqual([
      'shadcn:select-trigger',
      'shadcn:select-content'
    ])
    /** Option items. */
    const items = select.children?.[1]?.children ?? []
    expect(items.map((n) => [n.part, n.props?.value])).toEqual([
      ['shadcn:select-item', 'free'],
      ['shadcn:select-item', 'pro']
    ])
    expect(items[0]?.props?.text).toEqual({ $t: 'home.draft-form.plan.free' })
    /** Messages after the edit. */
    const messages = readFileSync(join(root, 'messages/common.ts'), 'utf8')
    expect(messages).toContain('"home.draft-form.qty": "qty"')
    expect(messages).toContain('"home.draft-form.submit": "提交"')
    expect(messages).toContain('"home.draft-form.plan.pro": "pro"')
    /** Groups of the qty control. */
    const scope = typesOf((await groupsOf(controls[1]?.id ?? '')) ?? [])
    expect(scope['$field:qty']).toBe('number')
    expect(scope['$form:canSubmit']).toBe('boolean')
  })

  it('refuses an unknown model, effect or parent before writing', async () => {
    /** Files before the edits. */
    const before = { ...snapshot('pages'), ...snapshot('messages') }
    for (const payload of [
      { page: 'home', parentId: 'root', model: 'nope' },
      { page: 'home', parentId: 'root', model: 'draft', submitEffect: 'nope' },
      { page: 'home', parentId: 'nope', model: 'draft' },
      { page: 'nope', parentId: 'root', model: 'draft' }
    ]) {
      /** Refusal. */
      const error = await failure('generate-form', payload)
      expect(error.message, JSON.stringify(payload)).toContain('"nope"')
    }
    expect({ ...snapshot('pages'), ...snapshot('messages') }).toEqual(before)
  })
})
