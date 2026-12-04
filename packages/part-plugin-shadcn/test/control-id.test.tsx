/**
 * `shadcn:input`, `shadcn:select-trigger` and `shadcn:switch` carry an `id` prop, so a
 * `shadcn:label` with a matching `htmlFor` focuses the control when it is clicked.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import inputPart, { ShadcnInput } from '../src/parts/input/index.tsx'
import { ShadcnSelect } from '../src/parts/select/index.tsx'
import triggerPart, { ShadcnSelectTrigger } from '../src/parts/select-trigger/index.tsx'
import switchPart, { ShadcnSwitch } from '../src/parts/switch/index.tsx'

/** Declared props of a part. */
function propsOf(part: unknown): Readonly<Record<string, unknown>> {
  return (part as { readonly props: Readonly<Record<string, unknown>> }).props
}

describe('control id', () => {
  it('declares an id prop on the input, select trigger and switch', () => {
    expect([inputPart, triggerPart, switchPart].map((part) => propsOf(part).id)).toEqual([
      'string',
      'string',
      'string'
    ])
  })

  it('renders the id on the focusable control', () => {
    expect([
      renderToStaticMarkup(<ShadcnInput id="prop-input-text" />).includes('id="prop-input-text"'),
      renderToStaticMarkup(
        <ShadcnSelect value="a">
          <ShadcnSelectTrigger id="prop-input-variant" />
        </ShadcnSelect>
      ).includes('id="prop-input-variant"'),
      renderToStaticMarkup(<ShadcnSwitch id="prop-input-wrap" />).includes('id="prop-input-wrap"'),
      renderToStaticMarkup(<ShadcnSwitch id="prop-input-wrap" label="Wrap" />).includes(
        'id="prop-input-wrap"'
      )
    ]).toEqual([true, true, true, true])
  })
})
