/**
 * Page settings as edit commands: `set-page` writes one top-level page field with an undo value and
 * refuses fields it does not own; `set-i18n-text` binds the page title and description meta to
 * messages; the root node's `stores` layer and the context a node provides are edited by
 * `set-layer`.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { executeEditCommand } from '../src/index.ts'

/** Temp project root of the current test. */
let root = ''

/** Writes a project-relative file. */
function put(rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Reads a project-relative file. */
function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

/** Parsed `pages/home.json`. */
function home(): Record<string, unknown> {
  return JSON.parse(read('pages/home.json')) as Record<string, unknown>
}

/** Runs an edit command and returns the error code it throws, or `ok`. */
function codeOf(command: string, payload: Record<string, unknown>): string {
  try {
    executeEditCommand(root, command, payload)
    return 'ok'
  } catch (error) {
    return String((error as { code?: unknown }).code)
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'page-settings-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'pages' }))
  put(
    'pages/home.json',
    `${JSON.stringify({ id: 'home', route: '/home', root: { id: 'root', part: 'box' } }, null, 2)}\n`
  )
  put(
    'messages/common.ts',
    `import { defineMessages } from '@migaia/part-host'

export const commonMessages = {
  en: { 'home.greeting': 'Hi' },
  zh: { 'home.greeting': '你好' }
} as const

export default defineMessages({
  defaultLocale: 'en',
  catalogs: 'commonMessages'
})
`
  )
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('set-page', () => {
  it('writes one field with its previous value, none when it was unset, and deletes it on null', () => {
    const set = executeEditCommand(root, 'set-page', {
      page: 'home',
      field: 'guard',
      value: 'auth-guard'
    })
    expect(home().guard).toBe('auth-guard')
    expect(set.previousValue).toBeUndefined()
    const route = executeEditCommand(root, 'set-page', {
      page: 'home',
      field: 'route',
      value: '/home/:id'
    })
    expect(route.previousValue).toBe('/home')
    const cleared = executeEditCommand(root, 'set-page', {
      page: 'home',
      field: 'guard',
      value: null
    })
    expect(cleared.previousValue).toBe('auth-guard')
    expect('guard' in home()).toBe(false)
  })

  it('refuses the tree, the id, unknown fields, unknown pages and layouts without writing', () => {
    const before = read('pages/home.json')
    expect(codeOf('set-page', { page: 'home', field: 'root', value: {} })).toBe(
      'EDIT_INVALID_COMMAND'
    )
    expect(codeOf('set-page', { page: 'home', field: 'id', value: 'other' })).toBe(
      'EDIT_INVALID_COMMAND'
    )
    expect(codeOf('set-page', { page: 'home', field: 'colour', value: 'red' })).toBe(
      'EDIT_INVALID_COMMAND'
    )
    expect(codeOf('set-page', { page: 'nope', field: 'guard', value: 'x' })).toBe(
      'EDIT_TARGET_NOT_FOUND'
    )
    expect(codeOf('set-page', { page: 'layout:board', field: 'guard', value: 'x' })).toBe(
      'EDIT_INVALID_COMMAND'
    )
    expect(read('pages/home.json')).toBe(before)
  })
})

describe('set-i18n-text on a page', () => {
  it('creates and binds a title key, then updates the same key', () => {
    const first = executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      target: { kind: 'page', name: 'title' },
      values: { zh: '首页', en: 'Home' }
    })
    expect(home().title).toEqual({ $t: 'home.title' })
    expect(first.previousTarget).toEqual({ exists: false })
    executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      target: { kind: 'page', name: 'title' },
      values: { zh: '主页' }
    })
    expect(home().title).toEqual({ $t: 'home.title' })
    const messages = read('messages/common.ts')
    expect(messages).toContain('"home.title": "主页"')
    expect(messages).toContain('"home.title": "Home"')
    expect(read('pages/home.json')).not.toContain('主页')
  })

  it('keeps one description meta entry bound to a message', () => {
    for (const zh of ['欢迎页', '欢迎来到首页'])
      executeEditCommand(root, 'set-i18n-text', {
        page: 'home',
        target: { kind: 'page', name: 'description' },
        values: { zh, en: 'Welcome' }
      })
    const meta = (home().document as { meta?: { name?: string; content?: unknown }[] }).meta ?? []
    expect(meta.filter((m) => m.name === 'description')).toEqual([
      { name: 'description', content: { $t: 'home.description' } }
    ])
    expect(read('messages/common.ts')).toContain('"home.description": "欢迎来到首页"')
  })

  it('refuses page target names other than title and description', () => {
    expect(
      codeOf('set-i18n-text', {
        page: 'home',
        target: { kind: 'page', name: 'route' },
        values: { zh: 'x' }
      })
    ).toBe('EDIT_INVALID_COMMAND')
  })
})

describe('page-level stores', () => {
  it('edits the root stores layer with set-layer', () => {
    const result = executeEditCommand(root, 'set-layer', {
      page: 'home',
      nodeId: 'root',
      layer: 'stores',
      value: ['cart']
    })
    expect((home().root as { stores?: unknown }).stores).toEqual(['cart'])
    expect(result.previousValue).toBeNull()
  })
})

describe('context provider', () => {
  it('sets and clears the context a node provides with set-layer', () => {
    executeEditCommand(root, 'set-layer', {
      page: 'home',
      nodeId: 'root',
      layer: 'context',
      value: 'session'
    })
    expect((home().root as { context?: unknown }).context).toBe('session')
    const cleared = executeEditCommand(root, 'set-layer', {
      page: 'home',
      nodeId: 'root',
      layer: 'context',
      value: null
    })
    expect((home().root as { context?: unknown }).context).toBeUndefined()
    expect(cleared.previousValue).toBe('session')
  })

  it('refuses a context value that is not a unit id', () => {
    expect(
      codeOf('set-layer', { page: 'home', nodeId: 'root', layer: 'context', value: { id: 'x' } })
    ).toBe('EDIT_INVALID_COMMAND')
  })
})
