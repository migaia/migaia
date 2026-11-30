/**
 * Fine-grained Tianshu part (`shadcn:tianshu-form-footer`): Hairline-separated form footer aligning
 * secondary and primary actions.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuFormFooter } from '../../tianshu/settings.tsx'

/** Props accepted by `TianshuFormFooterPart`. */
type ITianshuFormFooterPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuFormFooterPart',
  container: true,
  props: {},
  events: [],
  editor: {
    examples: [{ submitLabel: 'Save changes' }],
    category: 'layout',
    label: 'TianshuFormFooter',
    description: 'Hairline-separated form footer aligning secondary and primary actions.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuFormFooter` to `pages/*.json`. */
export function TianshuFormFooterPart(props: ITianshuFormFooterPartProps) {
  const Component = TianshuFormFooter as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component(props as Record<string, unknown>)}</>
}
