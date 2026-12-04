/**
 * `shadcn:input` emits `blur` with the text the field holds when focus leaves it, so metadata can
 * commit an edit once the user is done with the field instead of on every key.
 */
import { describe, expect, it } from 'vitest'
import inputPart, { ShadcnInput } from '../src/parts/input/index.tsx'

describe('input blur', () => {
  it('declares a string blur event', () => {
    /** Part metadata as declared. */
    const meta = inputPart as unknown as {
      readonly events: readonly string[]
      readonly eventPayloads: Readonly<Record<string, unknown>>
    }
    expect([meta.events, meta.eventPayloads.blur]).toEqual([
      ['change', 'submit', 'blur'],
      { type: 'string' }
    ])
  })

  it('emits the field text when focus leaves', () => {
    /** Values the part emitted on blur. */
    const blurred: string[] = []
    /** Rendered field element. */
    const field = ShadcnInput({ value: 'saved', onBlur: (value) => blurred.push(value) }) as {
      readonly props: { readonly onBlur: (event: { readonly target: { value: string } }) => void }
    }
    field.props.onBlur({ target: { value: 'typed' } })
    expect(blurred).toEqual(['typed'])
  })
})
