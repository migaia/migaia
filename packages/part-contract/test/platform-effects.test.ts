import { describe, expect, it } from 'vitest'
import {
  checkJsonValue,
  checkPlatformEffectArgs,
  CONFIRM_RESULT_JSON_SCHEMA,
  isSafeInternalPath,
  NAVIGATE_EFFECT,
  PlatformDerive,
  PlatformEffect
} from '../src/index.ts'

/** True when the args pass the effect's schema and cross-field checks. */
const ok = (id: string, args: unknown) => checkPlatformEffectArgs(id, args) === undefined
/** Minimal confirm args. */
const base = { name: 'delete-project', title: 'Delete?' }
/** Field list covering every field kind. */
const fields = [
  { name: 'title', label: 'Title', required: true },
  { name: 'body', label: 'Body', kind: 'textarea' },
  { name: 'change', label: 'Change', kind: 'select', options: [{ value: 'fix', label: 'Fix' }] },
  { name: 'tags', label: 'Tags', kind: 'tags' }
]

describe('platform effects', () => {
  it('registers eleven effect ids and the three platform derives', () => {
    expect(PlatformEffect).toEqual({
      confirm: 'part.confirm@1',
      dialogResolve: 'part.dialog.resolve@1',
      invalidate: 'part.invalidate@1',
      setState: 'part.set-state@1',
      read: 'part.read@1',
      formSubmit: 'part.form.submit@1',
      formReset: 'part.form.reset@1',
      hookCall: 'part.hook.call@1',
      dispatch: 'part.dispatch@1',
      statePatch: 'state.patch@1',
      localeSet: 'part.locale.set@1'
    })
    expect(PlatformDerive).toEqual({
      formsDirty: 'part.forms.dirty@1',
      subscriptionPending: 'part.subscription.pending@1',
      i18nError: 'part.i18n.error@1'
    })
  })

  it('accepts the documented confirm arguments', () => {
    const c = PlatformEffect.confirm
    expect(ok(c, { ...base, body: 'b', danger: true, match: { label: 'id', value: 'p1' } })).toBe(
      true
    )
    expect(
      ok(c, {
        ...base,
        choices: [
          { id: 'save', label: 'Save' },
          { id: 'discard', label: 'Discard' }
        ]
      })
    ).toBe(true)
    expect(
      ok(c, {
        ...base,
        fields,
        initial: { title: 't', tags: ['a'] },
        detail: { fragment: 'wbf-asset-usage@1', params: { id: 'a1' } },
        dismiss: { escape: false, outside: true }
      })
    ).toBe(true)
  })

  it('accepts set-state paths as dot paths or segment lists with references', () => {
    expect(ok(PlatformEffect.setState, { path: 'dialog.values.note', value: 'x' })).toBe(true)
    expect(
      ok(PlatformEffect.setState, { path: ['dialog', 'values', { $item: 'name' }], value: 'x' })
    ).toBe(true)
    expect(ok(PlatformEffect.setState, { path: [], value: 'x' })).toBe(false)
    expect(ok(PlatformEffect.setState, { path: [''], value: 'x' })).toBe(false)
  })

  it('ignores initial keys that name no field (a previous result can be passed back)', () => {
    expect(
      checkPlatformEffectArgs(PlatformEffect.confirm, {
        ...base,
        fields: [{ name: 'c', label: 'C' }],
        initial: { c: 'x', match: '', other: 'x' }
      })
    ).toBeUndefined()
  })

  it('rejects malformed confirm arguments', () => {
    const c = PlatformEffect.confirm
    const rejected = [
      { ...base, choices: [{ id: 'cancel', label: '取消' }] },
      { ...base, fields: [{ name: 'c', label: 'C', kind: 'select' }] },
      {
        ...base,
        fields: [{ name: 'c', label: 'C', kind: 'text', options: [{ value: 'a', label: 'A' }] }]
      },
      { ...base, fields: [{ name: 'c', label: 'C', kind: 'radio' }] },
      { ...base, fields: [{ name: 'c', label: 'C', multiline: true }] },
      { ...base, fields: [{ name: 'c', label: 'C' }], initial: { c: ['x'] } },
      { ...base, fields: [{ name: 'c', label: 'C' }], initial: { match: ['x'] } },
      { ...base, detail: { params: {} } },
      { ...base, choices: [] },
      { ...base, choices: Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, label: 'x' })) },
      {
        ...base,
        choices: [
          { id: 'a', label: 'A' },
          { id: 'a', label: 'B' }
        ]
      },
      { ...base, fields: [] },
      { ...base, fields: Array.from({ length: 9 }, (_, i) => ({ name: `f${i}`, label: 'x' })) },
      {
        ...base,
        fields: [
          { name: 'a', label: 'A' },
          { name: 'a', label: 'B' }
        ]
      },
      { ...base, fields: [{ name: 'match', label: 'M' }] },
      { ...base, confirmLabel: 'OK' },
      { ...base, form: 'x@1' },
      { title: 'x' },
      { ...base, name: 'Delete' },
      { ...base, name: '' },
      { ...base, name: 'a'.repeat(65) },
      { ...base, dismiss: { outside: 'yes' } },
      { ...base, dismiss: { escape: 1 } },
      { ...base, dismiss: { extra: true } }
    ]
    for (const args of rejected) expect(ok(c, args)).toBe(false)
  })

  it('checks results and dialog resolutions', () => {
    expect(
      checkJsonValue(CONFIRM_RESULT_JSON_SCHEMA, { choice: 'confirm', values: { note: 'x' } })
    ).toBeUndefined()
    expect(checkJsonValue(CONFIRM_RESULT_JSON_SCHEMA, { choice: null, values: {} })).toBeUndefined()
    expect(
      checkJsonValue(CONFIRM_RESULT_JSON_SCHEMA, { choice: null, values: { note: 'x' } })
    ).toBeUndefined()
    expect(checkJsonValue(CONFIRM_RESULT_JSON_SCHEMA, { values: {} })).toBeDefined()
    const r = PlatformEffect.dialogResolve
    expect(ok(r, { choice: 'discard', values: { note: 'x' } })).toBe(true)
    expect(ok(r, { choice: null })).toBe(true)
    expect(ok(r, { choice: null, values: { tags: ['a'] } })).toBe(true)
    expect(ok(r, { values: {} })).toBe(false)
    expect(ok(r, { choice: null, values: { n: 1 } })).toBe(false)
  })

  it('checks read and form effect arguments', () => {
    expect(
      ok(PlatformEffect.read, { resource: 'cmd.draft.runtime@1', args: { session: 's' } })
    ).toBe(true)
    expect(ok(PlatformEffect.read, { args: {} })).toBe(false)
    expect(ok(PlatformEffect.read, { resource: 'r@1', extra: 1 })).toBe(false)
    for (const id of [PlatformEffect.formSubmit, PlatformEffect.formReset]) {
      expect(ok(id, { state: 'page.form' })).toBe(true)
      expect(ok(id, {})).toBe(false)
    }
  })

  it('accepts only internal navigation paths', () => {
    expect(isSafeInternalPath('/t/a')).toBe(true)
    for (const text of ['//x', '/\\evil.com', 'https://x', 'x'])
      expect(isSafeInternalPath(text)).toBe(false)
    expect(ok(NAVIGATE_EFFECT, { to: '/t/a', replace: true, query: { next: '/x' } })).toBe(true)
    expect(ok(NAVIGATE_EFFECT, { to: '//evil' })).toBe(false)
    expect(ok(NAVIGATE_EFFECT, { to: '/\\evil.com' })).toBe(false)
    expect(ok(NAVIGATE_EFFECT, { to: '/a', query: { next: 'https://x' } })).toBe(false)
    expect(ok(NAVIGATE_EFFECT, { to: '/a', query: { next: '/\\evil.com' } })).toBe(false)
  })

  it('rejects Object.prototype property names as unknown platform effects', () => {
    for (const id of ['toString', 'constructor', 'valueOf', 'hasOwnProperty']) {
      expect(checkPlatformEffectArgs(id, { arbitrary: 1 })).toEqual({ path: '' })
    }
  })
})
