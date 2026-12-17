/**
 * Acceptance A09 (metadata) — page settings, step catalog, behaviour source, slots, overlay
 * triggers and fragments as agent-editable metadata (Addendum 41 §3). Every change goes through
 * `partom edit` on a local copy of the Demo, the way an agent works after a pull, and every refused
 * change leaves the files as they were. No browser; runs in seconds. Reviewer-owned; do not edit.
 */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HAN, REPO_ROOT } from './harness.ts'

/** The partom CLI entry run from source. */
const CLI = join(REPO_ROOT, 'packages/partom-cli/src/cli.ts')

/** Local copy of the Demo for the current test. */
let root = ''

/** The 17 step types of the `IStep` union (Addendum 41 §3.2). */
const STEP_TYPES = [
  'effect',
  'set',
  'patch',
  'dispatch',
  'resource',
  'invalidate',
  'dialog',
  'locale',
  'theme',
  'title',
  'clipboard',
  'scrollTo',
  'navigate',
  'download',
  'submitForm',
  'validateForm',
  'setField',
  'all',
  'transaction'
] as const

/** One page-tree node as read back from a page or fragment file. */
type INode = {
  id: string
  part?: string
  fragment?: string
  props?: Record<string, unknown>
  stores?: string[]
  slots?: Record<string, INode>
  children?: INode[]
}

/** One entry of `partom graph steps`. */
type IStepEntry = {
  type: string
  title?: { zh?: string; en?: string }
  args?: { name: string; kind: string; required?: boolean }[]
}

/** Argument names mapped to their kinds for step `type` in a catalog listing. */
function argKinds(steps: readonly IStepEntry[], type: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const arg of steps.find((s) => s.type === type)?.args ?? []) out[arg.name] = arg.kind
  return out
}

/** Runs the partom CLI on the local Demo copy; returns exit status and combined output. */
function partom(...args: string[]): { status: number | null; out: string } {
  const run = spawnSync('bun', [CLI, ...args, '--project', root], {
    encoding: 'utf8'
  })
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

/** Text of a project-relative file in the local Demo copy. */
function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

/** Parsed page file `pages/<id>.json`. */
function page(id: string): Record<string, unknown> & { root: INode } {
  return JSON.parse(read(`pages/${id}.json`)) as Record<string, unknown> & {
    root: INode
  }
}

/** Depth-first search for node `id` in a tree, looking through children and slots. */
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

/** Concatenated text of every messages unit. */
function messagesText(): string {
  const dir = join(root, 'messages')
  return readdirSync(dir)
    .map((name) => readFileSync(join(dir, name), 'utf8'))
    .join('\n')
}

/** Messages reported by `partom check` (strict when asked). */
function checkMessages(strict: boolean): { ok: boolean; messages: string[] } {
  const run = partom('check', ...(strict ? ['--strict'] : []))
  return {
    ok: /"ok": true/.test(run.out),
    messages: run.out.match(/"message": "(?:[^"\\]|\\.)*"/g) ?? []
  }
}

beforeEach(() => {
  root = join(mkdtempSync(join(tmpdir(), 'a09-meta-')), 'demo')
  cpSync(join(REPO_ROOT, 'examples/orders-app'), root, { recursive: true })
})

afterEach(() => {
  rmSync(dirname(root), { recursive: true, force: true })
})

describe('A09 page settings as metadata', () => {
  it('sets and clears one page field with an undo value, and refuses unknown fields and pages', () => {
    const set = editOk('set-page', {
      page: 'orders',
      field: 'guard',
      value: 'admin-route-guard'
    })
    expect(page('orders').guard).toBe('admin-route-guard')
    expect(set.previousValue).toBeUndefined()
    const cleared = editOk('set-page', {
      page: 'orders',
      field: 'guard',
      value: null
    })
    expect('guard' in page('orders')).toBe(false)
    expect(cleared.previousValue).toBe('admin-route-guard')

    const before = read('pages/orders.json')
    for (const [payload, code] of [
      [
        {
          page: 'orders',
          field: 'root',
          value: { id: 'x', part: 'shadcn:stack' }
        },
        'EDIT_INVALID_COMMAND'
      ],
      [{ page: 'orders', field: 'colour', value: 'red' }, 'EDIT_INVALID_COMMAND'],
      [{ page: 'nope', field: 'guard', value: 'admin-route-guard' }, 'EDIT_TARGET_NOT_FOUND']
    ] as const) {
      const run = edit('set-page', payload)
      expect(run.status, JSON.stringify(payload)).not.toBe(0)
      expect(run.out, JSON.stringify(payload)).toContain(code)
    }
    expect(read('pages/orders.json')).toBe(before)
  })

  it('writes page title and description as messages, never as literal text', () => {
    editOk('set-i18n-text', {
      page: 'orders',
      target: { kind: 'page', name: 'description' },
      values: {
        zh: '实时查看与筛选店铺订单',
        en: 'Browse and filter shop orders live'
      }
    })
    editOk('set-i18n-text', {
      page: 'orders',
      target: { kind: 'page', name: 'title' },
      values: { zh: '订单中心', en: 'Order hub' }
    })
    const text = read('pages/orders.json')
    for (const literal of [
      '实时查看与筛选店铺订单',
      'Browse and filter shop orders live',
      '订单中心',
      'Order hub'
    ])
      expect(text, literal).not.toContain(literal)
    // The title was already bound to a key: that key's values change, the binding stays.
    expect(page('orders').title).toEqual({ $t: 'orders.title' })
    const doc = JSON.stringify(page('orders').document ?? {})
    expect(doc).toMatch(/description/)
    expect(doc).toMatch(/\$t/)
    const messages = messagesText()
    for (const value of [
      '实时查看与筛选店铺订单',
      'Browse and filter shop orders live',
      '订单中心',
      'Order hub'
    ])
      expect(messages, value).toContain(value)
    expect(checkMessages(true).messages).toEqual([])
  })

  it('keeps page-level stores on the root stores layer, checked by store id', () => {
    editOk('set-layer', {
      page: 'orders',
      nodeId: 'layout',
      layer: 'stores',
      value: ['cart']
    })
    expect(page('orders').root.stores).toEqual(['cart'])
    expect(checkMessages(true).messages).toEqual([])
    editOk('set-layer', {
      page: 'orders',
      nodeId: 'layout',
      layer: 'stores',
      value: ['nope-store']
    })
    const check = checkMessages(false)
    expect(check.ok).toBe(false)
    expect(check.messages.filter((m) => m.includes('nope-store'))).toHaveLength(1)
  })
})

describe('A09 step catalog', () => {
  it('lists every step type once, localized, with typed arguments', () => {
    const run = partom('graph', 'steps')
    expect(run.status, run.out).toBe(0)
    const { steps } = JSON.parse(run.out) as { steps: IStepEntry[] }
    expect(steps.map((s) => s.type).sort()).toEqual([...STEP_TYPES].sort())
    for (const step of steps) {
      expect(step.title?.zh, step.type).toMatch(HAN)
      expect(step.title?.en, step.type).toBeTruthy()
    }
    expect(argKinds(steps, 'effect')).toMatchObject({ effect: 'effect' })
    expect(argKinds(steps, 'set')).toMatchObject({
      'set.store': 'store',
      'set.select': 'store-path',
      value: 'value'
    })
    expect(argKinds(steps, 'dialog')).toMatchObject({
      title: 'text',
      message: 'text'
    })
    expect(argKinds(steps, 'navigate')).toMatchObject({ navigate: 'route' })
    expect(argKinds(steps, 'all')).toMatchObject({ all: 'steps' })
  })
})

describe('A09 behaviour source', () => {
  it('replaces an effect source with an undo value, and refuses source the scanner cannot read', () => {
    const rel = 'effects/toggle-locale.ts'
    const original = read(rel)
    const next = original.replace('Toggles shop display locale', 'Switches the shop display locale')
    const result = editOk('set-unit-source', {
      kind: 'effect',
      id: 'toggle-locale',
      source: next
    })
    expect(read(rel)).toBe(next)
    expect(result.previousValue).toBe(original)

    // Syntax error: coded, with the line of the error, and nothing is written.
    const syntax = edit('set-unit-source', {
      kind: 'effect',
      id: 'toggle-locale',
      source: next.replace('export function toggleLocale(', 'export function toggleLocale((((')
    })
    expect(syntax.status).not.toBe(0)
    expect(syntax.out).toMatch(/"code"\s*:\s*"[A-Z][A-Z_]+"/)
    expect(syntax.out).toMatch(/\bline\b\D{0,4}\d+|"line"\s*:\s*\d+|:\d+:\d+/)
    expect(read(rel)).toBe(next)

    for (const broken of [
      // Not an effect any more.
      next.replace(/defineEffect/g, 'defineStore'),
      // `run` names a function that is gone.
      next.replace('export function toggleLocale(', 'export function renamedLocale(')
    ]) {
      const run = edit('set-unit-source', {
        kind: 'effect',
        id: 'toggle-locale',
        source: broken
      })
      expect(run.status).not.toBe(0)
      expect(run.out).toMatch(/"code"\s*:\s*"[A-Z][A-Z_]+"/)
      expect(read(rel)).toBe(next)
    }
  })
})

describe('A09 overlays', () => {
  it('composes an overlay from root, trigger and content parts through add-node', () => {
    const dialogPart = JSON.stringify(
      JSON.parse(partom('graph', 'part', 'shadcn:dialog').out) as unknown
    )
    expect(dialogPart).toMatch(/"propSpec"[\s\S]*"open"/)
    expect(dialogPart).not.toMatch(/"slots"[\s\S]*"trigger"/)

    editOk('add-node', {
      page: 'orders',
      parentId: 'layout',
      node: { id: 'a09-dialog', part: 'shadcn:dialog' }
    })
    editOk('add-node', {
      page: 'orders',
      parentId: 'a09-dialog',
      node: { id: 'a09-trigger', part: 'shadcn:dialog-trigger' }
    })
    editOk('add-node', {
      page: 'orders',
      parentId: 'a09-trigger',
      node: {
        id: 'a09-trigger-button',
        part: 'shadcn:button',
        props: { label: { $t: 'orders.reload' } }
      }
    })
    editOk('add-node', {
      page: 'orders',
      parentId: 'a09-dialog',
      node: { id: 'a09-content', part: 'shadcn:dialog-content' }
    })
    editOk('add-node', {
      page: 'orders',
      parentId: 'a09-content',
      node: {
        id: 'a09-title',
        part: 'shadcn:dialog-title',
        props: { text: { $t: 'orders.title' } }
      }
    })
    const dialog = findNode(page('orders').root, 'a09-dialog') as INode
    expect((dialog.children ?? []).map((c) => c.id)).toEqual(['a09-trigger', 'a09-content'])
    expect(dialog.slots).toBeUndefined()
    expect((findNode(dialog, 'a09-trigger') as INode).children?.[0]?.id).toBe('a09-trigger-button')

    // The root declares no slot, so filling a slot on it is refused without writing.
    const before = read('pages/orders.json')
    const slotted = edit('add-node', {
      page: 'orders',
      parentId: 'a09-dialog',
      slot: 'trigger',
      node: { id: 'a09-second', part: 'shadcn:button' }
    })
    expect(slotted.status).not.toBe(0)
    expect(slotted.out).toContain('EDIT_INVALID_COMMAND')
    expect(read('pages/orders.json')).toBe(before)

    expect(checkMessages(true).messages).toEqual([])
    const gen = partom('generate')
    expect(gen.status, gen.out).toBe(0)
  })
})

describe('A09 fragments', () => {
  it('extracts one node into a named fragment and keeps its address', () => {
    editOk('wrap-fragment', {
      page: 'orders',
      mode: 'extract',
      nodeId: 'reload',
      fragmentId: 'reload-block',
      title: { zh: '刷新块', en: 'Reload block' }
    })
    const fragment = JSON.parse(read('fragments/reload-block.json')) as {
      title?: unknown
      props?: Record<string, unknown>
      root: INode
    }
    expect(fragment.title).toEqual({ zh: '刷新块', en: 'Reload block' })
    expect(fragment.root.part).toBe('shadcn:button')
    expect(fragment.root.props?.label).toEqual({ $t: 'orders.reload' })
    const instance = findNode(page('orders').root, 'reload') as INode
    expect(instance.fragment).toBe('reload-block')
    expect(instance.children ?? []).toEqual([])

    // An existing fragment id is refused and nothing is written.
    const before = read('pages/orders.json')
    const taken = edit('wrap-fragment', {
      page: 'orders',
      mode: 'extract',
      nodeId: 'show-paid',
      fragmentId: 'reload-block',
      title: { zh: '重复', en: 'Duplicate' }
    })
    expect(taken.status).not.toBe(0)
    expect(taken.out).toContain('EDIT_INVALID_COMMAND')
    expect(read('pages/orders.json')).toBe(before)

    // Promoting a root prop to a parameter edits the fragment's props map, never its root.
    const rootBefore = JSON.stringify(fragment.root)
    editOk('set-unit-config', {
      kind: 'fragment',
      id: 'reload-block',
      config: { props: { label: 'text' } },
      merge: true
    })
    const promoted = JSON.parse(read('fragments/reload-block.json')) as {
      props?: Record<string, unknown>
      root: INode
    }
    expect(promoted.props).toMatchObject({ label: 'text' })
    expect(JSON.stringify(promoted.root)).toBe(rootBefore)

    editOk('set-prop', {
      page: 'orders',
      nodeId: 'reload',
      name: 'label',
      value: { $t: 'orders.showPaid' }
    })
    expect(checkMessages(true).messages).toEqual([])
    const gen = partom('generate')
    expect(gen.status, gen.out).toBe(0)
  })

  it('extracts sibling nodes into a stack fragment in their order', () => {
    editOk('wrap-fragment', {
      page: 'orders',
      mode: 'extract',
      nodeIds: ['reload', 'show-paid'],
      fragmentId: 'order-actions',
      title: { zh: '订单操作', en: 'Order actions' }
    })
    const fragment = JSON.parse(read('fragments/order-actions.json')) as {
      root: INode
    }
    expect(fragment.root.part).toBe('shadcn:stack')
    expect((fragment.root.children ?? []).map((c) => c.id)).toEqual(['reload', 'show-paid'])
    const toolbar = findNode(page('orders').root, 'toolbar') as INode
    const ids = (toolbar.children ?? []).map((c) => c.id)
    expect(ids).toContain('reload')
    expect(ids).not.toContain('show-paid')
    expect((findNode(toolbar, 'reload') as INode).fragment).toBe('order-actions')
    expect(checkMessages(true).messages).toEqual([])
  })
})
