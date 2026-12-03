/**
 * Fine-grained Tianshu part (`shadcn:tianshu-message-matrix`): side-by-side zh/en editable message
 * table.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuMessageMatrix } from '../../tianshu/message-matrix.tsx'

type ITianshuMessageMatrixPartProps = Readonly<Record<string, unknown>> & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuMessageMatrixPart',
  props: {
    keyHeader: 'string',
    zhHeader: 'string',
    enHeader: 'string',
    rows: 'array',
    readOnly: 'boolean',
    activeLocale: 'string'
  },
  events: ['change'],
  editor: {
    examples: [{ locales: ['zh', 'en'], rows: [] }],
    category: 'data',
    label: 'TianshuMessageMatrix',
    description: 'Side-by-side editable zh/en message catalog matrix.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuMessageMatrix` to `pages/*.json`. */
export function TianshuMessageMatrixPart(props: ITianshuMessageMatrixPartProps) {
  const Component = TianshuMessageMatrix as unknown as (input: Record<string, unknown>) => ReactNode
  return (
    <>
      {Component({
        keyHeader: '',
        zhHeader: '',
        enHeader: '',
        rows: [],
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
