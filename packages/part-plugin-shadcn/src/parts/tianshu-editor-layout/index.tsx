/**
 * Fine-grained Tianshu part (`shadcn:tianshu-editor-layout`): Three-pane editor shell (48px bar +
 * 264px left / 1fr canvas / 320px right).
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuEditorLayout } from '../../tianshu/editor-layout.tsx'

/** Props accepted by `TianshuEditorLayoutPart`. */
type ITianshuEditorLayoutPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuEditorLayoutPart',
  container: true,
  props: { leftAriaLabel: 'string', canvasAriaLabel: 'string', rightAriaLabel: 'string' },
  events: [],
  editor: {
    examples: [
      {
        leftAriaLabel: 'Outline and components',
        canvasAriaLabel: 'Canvas',
        rightAriaLabel: 'Inspector'
      }
    ],
    category: 'layout',
    label: 'TianshuEditorLayout',
    description: 'Three-pane editor shell (48px bar + 264px left / 1fr canvas / 320px right).'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuEditorLayout` to `pages/*.json`. */
export function TianshuEditorLayoutPart(props: ITianshuEditorLayoutPartProps) {
  const Component = TianshuEditorLayout as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component(props as Record<string, unknown>)}</>
}
