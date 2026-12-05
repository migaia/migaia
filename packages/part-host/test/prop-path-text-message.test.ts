/**
 * A text nested inside a prop value is a message too: `set-i18n-text` with a prop target and a
 * `path` (for example `columns`, `[1, 'header']`) binds `{ $t }` at that place only, keeps the key
 * of a header already bound to one, and its previous target restores the nested value for undo.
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

/** Columns of node `table` in `pages/home.json`. */
function columns(): Record<string, unknown>[] {
  /** Parsed page. */
  const page = JSON.parse(read('pages/home.json')) as {
    root: { children: { props: { columns: Record<string, unknown>[] } }[] }
  }
  return page.root.children[0].props.columns
}

/** Runs an edit command and returns the error code it throws, or `ok`. */
function codeOf(payload: Record<string, unknown>): string {
  try {
    executeEditCommand(root, 'set-i18n-text', payload)
    return 'ok'
  } catch (error) {
    return String((error as { code?: unknown }).code)
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'prop-path-text-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'paths' }))
  put(
    'pages/home.json',
    `${JSON.stringify(
      {
        id: 'home',
        route: '/home',
        root: {
          id: 'root',
          part: 'box',
          children: [
            {
              id: 'table',
              part: 'table',
              props: {
                columns: [
                  { field: 'id', header: { $t: 'orders.colId' } },
                  { field: 'amount', header: 'Amount' }
                ]
              }
            }
          ]
        }
      },
      null,
      2
    )}\n`
  )
  put(
    'messages/common.ts',
    `import { defineMessages } from '@migaia/part-host'

export const commonMessages = {
  en: { 'orders.colId': 'Order' },
  zh: { 'orders.colId': '订单' }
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

describe('set-i18n-text prop target with a path', () => {
  it('binds a literal column header to a new message and restores it on undo', () => {
    const target = { kind: 'prop', name: 'columns', path: [1, 'header'] }
    const res = executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'table',
      target,
      values: { zh: '金额', en: 'Amount' }
    }) as { messageKey: string; previousTarget?: unknown; previousValues: unknown }
    expect(res.previousTarget).toEqual({ exists: true, value: 'Amount' })
    expect(res.messageKey).toBe('home.table.columns.1.header')
    expect(columns()[1]).toEqual({ field: 'amount', header: { $t: res.messageKey } })
    expect(columns()[0]).toEqual({ field: 'id', header: { $t: 'orders.colId' } })
    expect(read('messages/common.ts')).toContain('金额')

    executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'table',
      target,
      key: res.messageKey,
      values: res.previousValues,
      restoreTarget: res.previousTarget
    })
    expect(columns()[1]).toEqual({ field: 'amount', header: 'Amount' })
  })

  it('updates the message of a header already bound to one in place', () => {
    const res = executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'table',
      target: { kind: 'prop', name: 'columns', path: [0, 'header'] },
      values: { zh: '单号', en: 'Order no.' }
    }) as { messageKey: string }
    expect(res.messageKey).toBe('orders.colId')
    expect(columns()[0]).toEqual({ field: 'id', header: { $t: 'orders.colId' } })
    expect(read('messages/common.ts')).toContain('单号')
    expect(read('messages/common.ts')).not.toContain("'订单'")
  })

  it('refuses a missing column and a malformed path without writing', () => {
    const before = read('pages/home.json')
    expect(
      codeOf({
        page: 'home',
        nodeId: 'table',
        target: { kind: 'prop', name: 'columns', path: [5, 'header'] },
        values: { zh: '甲', en: 'A' }
      })
    ).toBe('EDIT_TARGET_NOT_FOUND')
    expect(
      codeOf({
        page: 'home',
        nodeId: 'table',
        target: { kind: 'prop', name: 'columns', path: [] },
        values: { zh: '甲', en: 'A' }
      })
    ).toBe('EDIT_INVALID_COMMAND')
    expect(read('pages/home.json')).toBe(before)
  })
})
