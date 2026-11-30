/**
 * Fine-grained Tianshu part (`shadcn:tianshu-upgrade-diff`): audited package/library upgrade diff
 * panel.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuUpgradeDiff } from '../../tianshu/upgrade-diff.tsx'

type ITianshuUpgradeDiffPartProps = Readonly<Record<string, unknown>> & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuUpgradeDiffPart',
  props: {
    title: 'string',
    subtitle: 'string',
    packageHeader: 'string',
    beforeHeader: 'string',
    afterHeader: 'string',
    rows: 'array',
    notes: 'string',
    applyLabel: 'string',
    undoLabel: 'string'
  },
  events: ['apply', 'undo'],
  editor: {
    examples: [
      {
        title: 'Upgrade to v1.1.0',
        beforeHeader: 'Current',
        afterHeader: 'Incoming',
        applyLabel: 'Apply'
      }
    ],
    category: 'data',
    label: 'TianshuUpgradeDiff',
    description: 'Audited upgrade-offer diff panel with Apply and Undo actions.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuUpgradeDiff` to `pages/*.json`. */
export function TianshuUpgradeDiffPart(props: ITianshuUpgradeDiffPartProps) {
  const Component = TianshuUpgradeDiff as unknown as (input: Record<string, unknown>) => ReactNode
  return (
    <>
      {Component({
        title: '',
        packageHeader: '',
        beforeHeader: '',
        afterHeader: '',
        rows: [],
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
