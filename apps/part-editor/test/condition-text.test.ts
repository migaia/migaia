/**
 * The visibility section takes a whole condition typed as text: store fields (`ui.open`), derives
 * (`derive:flags.show`), form fields (`$field.kind`) and form state (`$form.canSubmit`), compared
 * with `==` / `!=` and joined by `&&`, `||`, `!` and parentheses. The same text is shown again for
 * a stored condition; a condition the text cannot express shows nothing, and text that is not a
 * condition is refused.
 */
import { describe, expect, it } from 'vitest'
import { parseCondition } from '../metadata/helpers/condition-parse.ts'
import { conditionText } from '../metadata/helpers/condition-text.ts'

describe('condition text', () => {
  it('reads store fields, form fields and comparisons joined by &&', () => {
    expect(parseCondition('ui.open && $field.kind == "card"')).toEqual({
      $and: [{ store: 'ui', select: 'open' }, { $eq: [{ $field: 'kind' }, 'card'] }]
    })
  })

  it('reads !, ||, parentheses, derives, form state and number literals', () => {
    expect(parseCondition('!(derive:flags.show || $form.canSubmit) && ui.count != 0')).toEqual({
      $and: [
        { $not: { $or: [{ derive: 'flags', select: 'show' }, { $form: 'canSubmit' }] } },
        { $ne: [{ store: 'ui', select: 'count' }, 0] }
      ]
    })
    expect(parseCondition("derive:flags || ui.mode == 'dark' || ui.on == true")).toEqual({
      $or: [
        { derive: 'flags' },
        { $eq: [{ store: 'ui', select: 'mode' }, 'dark'] },
        { $eq: [{ store: 'ui', select: 'on' }, true] }
      ]
    })
  })

  it('shows a stored condition as the text that reads back to it', () => {
    for (const text of [
      'ui.open && $field.kind == "card"',
      '!(derive:flags.show || $form.canSubmit) && ui.count != 0',
      '(ui.a || ui.b) && !ui.c',
      'ui.list.length == 0'
    ]) {
      expect(conditionText(parseCondition(text))).toBe(text)
    }
  })

  it('refuses text that is not a condition', () => {
    for (const text of [
      'ui.open &&',
      'ui',
      '(ui.a',
      'ui.a ui.b',
      '"card"',
      'ui.a == ',
      'ui.a = 1',
      '$item.name == 1'
    ]) {
      expect(parseCondition(text)).toBeUndefined()
    }
  })

  it('shows nothing for a condition the text cannot express', () => {
    expect(conditionText({ store: 'ui', select: 'rows', key: 1 })).toBeUndefined()
    expect(conditionText({ $result: true })).toBeUndefined()
    expect(
      conditionText({ $and: [{ store: 'ui', select: 'a' }, { $error: true }] })
    ).toBeUndefined()
  })
})
