/**
 * Fine-grained Tianshu part (`shadcn:tianshu-preset-cards`): Three-column selectable preset card
 * radiogroup.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuPresetCards } from '../../tianshu/form-primitives.tsx'

/** Props accepted by `TianshuPresetCardsPart`. */
type ITianshuPresetCardsPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuPresetCardsPart',
  props: { items: 'array', value: 'string', ariaLabel: 'string' },
  events: ['change'],
  editor: {
    examples: [{ items: [] }],
    category: 'layout',
    label: 'TianshuPresetCards',
    description: 'Three-column selectable preset card radiogroup.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuPresetCards` to `pages/*.json`. */
export function TianshuPresetCardsPart(props: ITianshuPresetCardsPartProps) {
  const Component = TianshuPresetCards as unknown as (input: Record<string, unknown>) => ReactNode
  return (
    <>
      {Component({
        items: [],
        value: '',
        onChange: () => {},
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
