/**
 * A text argument of an event-chain step is a message: `set-i18n-text` with a step target creates
 * or updates the key and binds `{ $t }` on the step in one command, nested steps included, and its
 * previous target restores the step for undo.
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

/** Steps of the `press` chain of node `btn` in `pages/home.json`. */
function pressSteps(): Record<string, unknown>[] {
  /** Parsed page. */
  const page = JSON.parse(read('pages/home.json')) as {
    root: { children: { on: { press: { steps: Record<string, unknown>[] } } }[] }
  }
  return page.root.children[0].on.press.steps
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
  root = mkdtempSync(join(tmpdir(), 'step-text-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'steps' }))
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
              id: 'btn',
              part: 'button',
              on: {
                press: {
                  steps: [
                    JSON.parse('{"dialog":"confirm","then":[{"dialog":"toast"}]}'),
                    { set: { store: 'ui', select: 'paid' }, value: true }
                  ]
                }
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

describe('set-i18n-text step target', () => {
  it('binds a step text to a new message and updates it in place later', () => {
    const target = { kind: 'step', name: 'title', event: 'press', path: ['steps', 0] }
    const first = executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'btn',
      target,
      values: { zh: '确认筛选', en: 'Confirm filter' }
    }) as { messageKey: string; previousTarget?: { exists: boolean } }
    expect(first.previousTarget).toEqual({ exists: false })
    expect(pressSteps()[0].title).toEqual({ $t: first.messageKey })
    expect(read('messages/common.ts')).toContain('确认筛选')

    const second = executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'btn',
      target,
      values: { zh: '确认', en: 'Confirm' }
    }) as { messageKey: string }
    expect(second.messageKey).toBe(first.messageKey)
    expect(read('messages/common.ts')).toContain('确认')
    expect(read('messages/common.ts')).not.toContain('确认筛选')
  })

  it('binds a nested step text and restores the step on undo', () => {
    const target = { kind: 'step', name: 'message', event: 'press', path: ['steps', 0, 'then', 0] }
    const res = executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'btn',
      target,
      values: { zh: '已切换', en: 'Switched' }
    }) as { messageKey: string; previousTarget?: unknown; previousValues: unknown }
    expect((pressSteps()[0].then as Record<string, unknown>[])[0].message).toEqual({
      $t: res.messageKey
    })
    executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'btn',
      target,
      key: res.messageKey,
      values: res.previousValues,
      restoreTarget: res.previousTarget
    })
    expect((pressSteps()[0].then as Record<string, unknown>[])[0]).toEqual({ dialog: 'toast' })
  })

  it('refuses a missing step and a malformed step target without writing', () => {
    const before = read('pages/home.json')
    expect(
      codeOf({
        page: 'home',
        nodeId: 'btn',
        target: { kind: 'step', name: 'title', event: 'press', path: ['steps', 9] },
        values: { zh: '甲', en: 'A' }
      })
    ).toBe('EDIT_TARGET_NOT_FOUND')
    expect(
      codeOf({
        page: 'home',
        nodeId: 'btn',
        target: { kind: 'step', name: 'title', event: 'press' },
        values: { zh: '甲', en: 'A' }
      })
    ).toBe('EDIT_INVALID_COMMAND')
    expect(read('pages/home.json')).toBe(before)
  })
})
