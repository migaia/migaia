/**
 * Fine-grained Tianshu part (`shadcn:tianshu-editor-bar`): 48px editor top bar with brand mark,
 * crumbs, segmented controls, undo/redo, and sync dot.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuEditorBar } from '../../tianshu/editor-bar.tsx'

/** Props accepted by `TianshuEditorBarPart`. */
type ITianshuEditorBarPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuEditorBarPart',
  container: true,
  props: {
    brandTitle: 'string',
    crumbs: 'array',
    crumbsAriaLabel: 'string',
    modeGroups: 'array',
    undoLabel: 'string',
    canUndo: 'boolean',
    redoLabel: 'string',
    canRedo: 'boolean',
    syncStatus: 'object'
  },
  events: ['undo', 'redo'],
  editor: {
    examples: [{ brandTitle: 'Tianshu', undoLabel: 'Undo', redoLabel: 'Redo', canUndo: true }],
    category: 'layout',
    label: 'TianshuEditorBar',
    description:
      '48px editor top bar with brand mark, crumbs, segmented controls, undo/redo, and sync dot.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuEditorBar` to `pages/*.json`. */
export function TianshuEditorBarPart(props: ITianshuEditorBarPartProps) {
  const Component = TianshuEditorBar as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ crumbs: [], modeGroups: [], ...(props as Record<string, unknown>) })}</>
}
