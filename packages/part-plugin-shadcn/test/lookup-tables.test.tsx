/**
 * Parts that map a prop to classes through a lookup table read only the table's own keys. A value
 * such as `constructor` or `toString` used to reach `Object.prototype` and put function source into
 * the class list.
 */
import { createElement as h, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ShadcnAvatar } from '../src/parts/avatar/index.tsx'
import { ShadcnSkeleton } from '../src/parts/skeleton/index.tsx'
import { ShadcnSpinner } from '../src/parts/spinner/index.tsx'
import { ShadcnStack } from '../src/parts/stack/index.tsx'
import { ShadcnText } from '../src/parts/text/index.tsx'

/** Keys that exist on `Object.prototype` but in no lookup table. */
const PROTOTYPE_KEYS = ['constructor', 'toString', 'hasOwnProperty'] as const

/** Elements that pass `key` to every table-backed prop. */
function partsWith(key: string): readonly ReactElement[] {
  return [
    h(ShadcnStack, { align: key, justify: key, gap: key, padding: key } as never),
    h(ShadcnText, { text: 'x', variant: key, size: key } as never),
    h(ShadcnSkeleton, { rounded: key } as never),
    h(ShadcnSpinner, { size: key } as never),
    h(ShadcnAvatar, { fallback: 'AL', size: key } as never)
  ]
}

describe('class lookup tables', () => {
  it('ignore prototype keys', () => {
    for (const key of PROTOTYPE_KEYS) {
      for (const element of partsWith(key)) {
        expect(renderToStaticMarkup(element)).not.toMatch(/native code|function /)
      }
    }
  })
})
