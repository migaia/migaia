/**
 * The choices of a scale region (which axis it resizes along, which edge holds the splitter) carry
 * labels in both languages, so the inspector does not show the raw tokens `x`, `y`, `end`,
 * `start`.
 */
import { describe, expect, it } from 'vitest'
import scaleRegion from '../src/parts/scale-region/index.tsx'

/** Prop spec with enum options and their labels. */
type IOptionSpec = {
  readonly options?: readonly string[]
  readonly optionLabels?: Readonly<Record<string, { readonly zh?: string; readonly en?: string }>>
}

describe('scale region option labels', () => {
  it('labels every axis and edge option in Chinese and English', () => {
    /** Declared props of the part. */
    const props = (scaleRegion as unknown as { readonly props: Record<string, IOptionSpec> }).props
    for (const name of ['axis', 'edge']) {
      const spec = props[name] as IOptionSpec
      for (const option of spec.options ?? []) {
        expect(spec.optionLabels?.[option]?.zh, `${name}=${option}`).toMatch(/[一-鿿]/)
        expect(spec.optionLabels?.[option]?.en, `${name}=${option}`).toBeTruthy()
      }
    }
  })
})
