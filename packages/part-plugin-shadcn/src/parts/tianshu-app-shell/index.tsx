/**
 * Fine-grained Tianshu part (`shadcn:tianshu-app-shell`): Two-column Tianshu app shell (248px rail +
 * sticky header + content column).
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuAppShell } from '../../tianshu/app-shell.tsx'

/** Props accepted by `TianshuAppShellPart`. */
type ITianshuAppShellPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuAppShellPart',
  container: true,
  props: { rail: 'object', header: 'object' },
  events: [],
  editor: {
    examples: [{ rail: 'Navigation', header: 'Overview' }],
    category: 'layout',
    label: 'TianshuAppShell',
    description: 'Two-column Tianshu app shell (248px rail + sticky header + content column).'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuAppShell` to `pages/*.json`. */
export function TianshuAppShellPart(props: ITianshuAppShellPartProps) {
  const Component = TianshuAppShell as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component(props as Record<string, unknown>)}</>
}
