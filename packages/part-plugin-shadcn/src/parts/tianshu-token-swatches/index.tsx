/**
 * Fine-grained Tianshu part (`shadcn:tianshu-token-swatches`): live dark/light OKLCH token table &
 * swatches.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuTokenSwatches } from '../../tianshu/token-swatches.tsx'

type ITianshuTokenSwatchesPartProps = Readonly<Record<string, unknown>> & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuTokenSwatchesPart',
  props: {
    tokenHeader: 'string',
    darkHeader: 'string',
    lightHeader: 'string',
    rows: 'array'
  },
  events: [],
  editor: {
    examples: [{ tokenHeader: 'Token', darkHeader: 'Dark', lightHeader: 'Light', rows: [] }],
    category: 'data',
    label: 'TianshuTokenSwatches',
    description: 'Live dark and light OKLCH design token table with colour swatches.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuTokenSwatches` to `pages/*.json`. */
export function TianshuTokenSwatchesPart(props: ITianshuTokenSwatchesPartProps) {
  const Component = TianshuTokenSwatches as unknown as (input: Record<string, unknown>) => ReactNode
  return (
    <>
      {Component({
        tokenHeader: '',
        darkHeader: '',
        lightHeader: '',
        rows: [],
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
