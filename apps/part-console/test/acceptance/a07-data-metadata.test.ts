/**
 * Acceptance A07 (metadata) — typed data sources, list templates, columns from a source and forms
 * from a model, as agent-editable metadata (Addendum 44 §2). `partom graph sources` lists what a
 * node can bind to, typed without the TypeScript compiler; `columns-from-source` and
 * `generate-form` are edit commands, so an agent builds the same table and form the editor does.
 * Every refused change leaves the files as they were. No browser; runs in seconds. Reviewer-owned;
 * do not edit.
 */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { REPO_ROOT } from './harness.ts'

/** The partom CLI entry run from source. */
const CLI = join(REPO_ROOT, 'packages/partom-cli/src/cli.ts')

/** Local copy of the Demo for the current test. */
let root = ''

/** One page-tree node as read back from a page file. */
type INode = {
  id: string
  part?: string
  field?: string
  form?: { model?: string }
  props?: Record<string, unknown>
  bind?: Record<string, unknown>
  on?: Record<string, unknown>
  when?: unknown
  template?: { rows?: unknown; itemKey?: string }
  slots?: Record<string, INode>
  children?: INode[]
}

/** One entry of `partom graph sources`. */
type ISourceEntry = {
  binding: unknown
  label: string
  type: string
  children?: ISourceEntry[]
}

/** One group of `partom graph sources`. */
type ISourceGroup = {
  kind: string
  title?: { zh?: string; en?: string }
  entries: ISourceEntry[]
}

/** Runs the partom CLI on the local Demo copy; returns exit status and combined output. */
function partom(...args: string[]): { status: number | null; out: string } {
  const run = spawnSync('bun', [CLI, ...args, '--project', root], { encoding: 'utf8' })
  return { status: run.status, out: `${run.stdout}${run.stderr}` }
}

/** Runs one edit command with a JSON payload. */
function edit(command: string, payload: unknown): { status: number | null; out: string } {
  return partom('edit', command, JSON.stringify(payload))
}

/** Runs one edit command that must succeed and returns its parsed JSON result. */
function editOk(command: string, payload: unknown): Record<string, unknown> {
  const run = edit(command, payload)
  expect(run.status, `partom edit ${command}:\n${run.out}`).toBe(0)
  return JSON.parse(run.out.slice(run.out.indexOf('{'), run.out.lastIndexOf('}') + 1)) as Record<
    string,
    unknown
  >
}

/** The source groups node `node` of page `pageId` can bind to. */
function sources(pageId: string, node: string): ISourceGroup[] {
  const run = partom('graph', 'sources', pageId, node)
  expect(run.status, run.out).toBe(0)
  return (JSON.parse(run.out) as { groups: ISourceGroup[] }).groups
}

/** Every entry of `groups`, children included, keyed by canonical label. */
function byLabel(groups: readonly ISourceGroup[]): Map<string, ISourceEntry> {
  const out = new Map<string, ISourceEntry>()
  const stack: ISourceEntry[] = groups.flatMap((g) => g.entries)
  while (stack.length > 0) {
    const entry = stack.pop() as ISourceEntry
    out.set(entry.label, entry)
    for (const child of entry.children ?? []) stack.push(child)
  }
  return out
}

/** Text of a project-relative file in the local Demo copy. */
function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

/** Parsed page file `pages/<id>.json`. */
function page(id: string): { root: INode } & Record<string, unknown> {
  return JSON.parse(read(`pages/${id}.json`)) as { root: INode } & Record<string, unknown>
}

/** Depth-first search for node `id`, looking through children and slots. */
function findNode(node: INode, id: string): INode | undefined {
  const stack: INode[] = [node]
  while (stack.length > 0) {
    const cur = stack.pop() as INode
    if (cur.id === id) return cur
    for (const child of cur.children ?? []) stack.push(child)
    for (const slotted of Object.values(cur.slots ?? {})) stack.push(slotted)
  }
  return undefined
}

/** Every node below `node` in document order, `node` first. */
function flatten(node: INode): INode[] {
  const out: INode[] = []
  const stack: INode[] = [node]
  while (stack.length > 0) {
    const cur = stack.pop() as INode
    out.push(cur)
    for (const child of [...(cur.children ?? [])].reverse()) stack.push(child)
  }
  return out
}

/** Concatenated text of every messages unit. */
function messagesText(): string {
  const dir = join(root, 'messages')
  return readdirSync(dir)
    .map((name) => readFileSync(join(dir, name), 'utf8'))
    .join('\n')
}

beforeEach(() => {
  root = join(mkdtempSync(join(tmpdir(), 'a07-meta-')), 'demo')
  cpSync(join(REPO_ROOT, 'examples/orders-app'), root, { recursive: true })
})

afterEach(() => {
  rmSync(dirname(root), { recursive: true, force: true })
})

describe('A07 typed sources', () => {
  it('lists stores, derives, resources, contexts and messages in order, each typed', () => {
    const groups = sources('orders', 'live-table-caption')
    expect(groups.map((g) => g.kind)).toEqual(['store', 'derive', 'resource', 'context', 't'])
    for (const group of groups) {
      expect(group.title?.zh, group.kind).toMatch(/\p{Script=Han}/u)
      expect(group.title?.en, group.kind).toBeTruthy()
    }
    const entries = byLabel(groups)
    expect(entries.get('store:orders.items')?.type).toBe('IOrder[]')
    expect(entries.get('store:orders.loading')?.type).toBe('boolean')
    expect(entries.get('store:filters.status')?.type).toBe('string')
    expect(entries.get('store:settings.currency')?.type).toBe('string')
    expect(entries.get('derive:order-stats.count')?.type).toBe('number')
    expect(entries.get('derive:order-stats.total')?.type).toBe('unknown')
    expect(entries.get('resource:order-list.list')?.type).toBe('IOrder[]')
    expect(entries.get('context:shop.currency')?.type).toBe('string')
    expect(entries.get('store:orders.loading')?.binding).toEqual({
      store: 'orders',
      select: 'loading'
    })
    expect(entries.get('derive:order-stats.count')?.binding).toEqual({
      derive: 'order-stats',
      select: 'count'
    })
    expect(entries.get('resource:order-list.list')?.binding).toEqual({
      resource: 'order-list.list'
    })
    expect(entries.get('context:shop.currency')?.binding).toEqual({
      context: 'shop',
      field: 'currency'
    })
    expect(entries.get('$t:orders.title')?.binding).toEqual({ $t: 'orders.title' })
  })

  it('describes the item of an array source with typed children', () => {
    const items = byLabel(sources('orders', 'live-table-caption')).get('resource:order-list.list')
    expect(
      Object.fromEntries((items?.children ?? []).map((child) => [child.label, child.type]))
    ).toEqual({
      'resource:order-list.list[].id': 'string',
      'resource:order-list.list[].customer': 'string',
      'resource:order-list.list[].amount': 'number',
      'resource:order-list.list[].status': "'new' | 'paid' | 'shipped'"
    })
  })

  it('adds route params, template items, form fields and form state only in their scope', () => {
    editOk('set-page', { page: 'orders', field: 'route', value: '/orders/:id' })
    editOk('add-node', {
      page: 'orders',
      parentId: 'live-content',
      node: { id: 'a07-list', part: 'shadcn:stack' }
    })
    editOk('set-layer', {
      page: 'orders',
      nodeId: 'a07-list',
      layer: 'template',
      value: { rows: { resource: 'order-list.list' }, itemKey: 'id' }
    })
    editOk('add-node', {
      page: 'orders',
      parentId: 'a07-list',
      node: { id: 'a07-list-name', part: 'shadcn:text' }
    })
    const inside = sources('orders', 'a07-list-name')
    expect(inside.map((g) => g.kind)).toEqual([
      'store',
      'derive',
      'resource',
      'context',
      'route',
      'item',
      't'
    ])
    const entries = byLabel(inside)
    expect(entries.get('$route:id')).toMatchObject({ binding: { $route: 'id' }, type: 'string' })
    expect(entries.get('$item:customer')).toMatchObject({
      binding: { $item: 'customer' },
      type: 'string'
    })
    expect(entries.get('$item:amount')?.type).toBe('number')
    expect(sources('orders', 'live-table-caption').map((g) => g.kind)).not.toContain('item')

    editOk('generate-form', { page: 'orders', parentId: 'live-content', model: 'order-draft' })
    const control = flatten(page('orders').root).find((n) => n.field === 'amount')
    expect(control, 'generated amount control').toBeDefined()
    const formScope = byLabel(sources('orders', control?.id ?? ''))
    expect(formScope.get('$field:amount')).toMatchObject({
      binding: { $field: 'amount' },
      type: 'number'
    })
    expect(formScope.get('$field:customer.error')?.binding).toEqual({
      $field: 'customer',
      select: 'error'
    })
    expect(formScope.get('$form:canSubmit')).toMatchObject({
      binding: { $form: 'canSubmit' },
      type: 'boolean'
    })
  })

  it('refuses an unknown page or node', () => {
    for (const args of [
      ['nope', 'x'],
      ['orders', 'nope']
    ]) {
      const run = partom('graph', 'sources', ...args)
      expect(run.status, args.join(' ')).not.toBe(0)
      expect(run.out, args.join(' ')).toContain('USAGE_INVALID')
      expect(run.out, args.join(' ')).not.toContain('unknown query')
    }
  })
})

describe('A07 columns from a source', () => {
  it('writes one column per scalar item field with message headers in one edit', () => {
    const before = messagesText()
    const result = editOk('columns-from-source', { page: 'orders', nodeId: 'live-table' })
    expect(result).toHaveProperty('previousValue')
    const columns = findNode(page('orders').root, 'live-table')?.props?.columns as {
      field: string
      header: { $t?: string }
    }[]
    expect(columns.map((c) => c.field)).toEqual(['id', 'customer', 'amount', 'status'])
    const after = messagesText()
    for (const column of columns) {
      expect(column.header.$t, column.field).toBeTypeOf('string')
      const key = (column.header.$t as string).split('.').pop() as string
      expect(before.includes(key) || after.includes(key), column.field).toBe(true)
    }
    expect(after).not.toBe(before)
  })

  it('refuses a source whose item type is unknown and leaves the files as they were', () => {
    const before = read('pages/orders.json')
    const messages = messagesText()
    const run = edit('columns-from-source', { page: 'orders', nodeId: 'table' })
    expect(run.status).not.toBe(0)
    expect(run.out).toContain('EDIT_INVALID_COMMAND')
    expect(run.out).toContain('visible-orders')
    expect(read('pages/orders.json')).toBe(before)
    expect(messagesText()).toBe(messages)
  })
})

describe('A07 form from a model', () => {
  it('generates label, control and error per field, an announcement and a submit chain', () => {
    const result = editOk('generate-form', {
      page: 'create-order',
      parentId: 'create-order-layout',
      model: 'order-draft',
      submitEffect: 'load-orders'
    })
    expect(result).toHaveProperty('previousValue')
    const all = flatten(page('create-order').root)
    const formNode = all.find((n) => n.form?.model === 'order-draft')
    expect(formNode, 'node with the form layer').toBeDefined()
    const inForm = flatten(formNode as INode)
    const controls = inForm.filter((n) => n.field !== undefined)
    expect(controls.map((n) => [n.field, n.part, n.props?.type])).toEqual([
      ['customer', 'shadcn:input', undefined],
      ['code', 'shadcn:input', undefined],
      ['amount', 'shadcn:input', 'number'],
      ['notes', 'shadcn:input', undefined]
    ])
    for (const field of ['customer', 'code', 'amount', 'notes']) {
      const label = inForm.find(
        (n) => n.part === 'shadcn:label' && JSON.stringify(n.bind).includes(`"$field":"${field}"`)
      )
      expect(label?.bind?.htmlFor, field).toEqual({ $field: field, select: 'controlId' })
      expect(label?.props?.text, field).toEqual({ $t: `createOrder.${field}Label` })
      const error = inForm.find(
        (n) =>
          n.part === 'shadcn:field-error' && JSON.stringify(n.bind).includes(`"$field":"${field}"`)
      )
      expect(error?.bind, field).toEqual({
        message: { $field: field, select: 'error' },
        errorId: { $field: field, select: 'errorId' }
      })
    }
    expect(inForm.find((n) => n.part === 'shadcn:live-region')?.bind?.message).toEqual({
      $form: 'announcement'
    })
    const submit = inForm.filter((n) => n.part === 'shadcn:button').pop()
    expect(JSON.stringify(submit?.on)).toBe(
      '{"press":{"steps":[{"submitForm":true,"then":[{"when":{"$result":"ok"},' +
        '"effect":"load-orders","args":{"values":{"$result":"values"}}}]}]}}'
    )
    expect(partom('check', '--strict').out).toMatch(/"ok": true/)
  })

  it('refuses an unknown model, effect or parent and leaves the page as it was', () => {
    const before = read('pages/create-order.json')
    for (const payload of [
      { page: 'create-order', parentId: 'create-order-layout', model: 'nope' },
      {
        page: 'create-order',
        parentId: 'create-order-layout',
        model: 'order-draft',
        submitEffect: 'nope'
      },
      { page: 'create-order', parentId: 'nope', model: 'order-draft' }
    ]) {
      const run = edit('generate-form', payload)
      expect(run.status, JSON.stringify(payload)).not.toBe(0)
      expect(run.out, JSON.stringify(payload)).toMatch(/EDIT_INVALID_COMMAND|EDIT_TARGET_NOT_FOUND/)
      expect(run.out, JSON.stringify(payload)).toMatch(/\\"nope\\"/)
    }
    expect(read('pages/create-order.json')).toBe(before)
  })
})
