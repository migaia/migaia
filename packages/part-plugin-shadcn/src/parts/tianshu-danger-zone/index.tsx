/**
 * Fine-grained Tianshu part (`shadcn:tianshu-danger-zone`): Destructive settings zone with hairline
 * danger border and confirmation slot.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuDangerZone } from '../../tianshu/settings.tsx'

/** Props accepted by `TianshuDangerZonePart`. */
type ITianshuDangerZonePartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuDangerZonePart',
  container: true,
  props: { title: 'string', description: 'string' },
  events: [],
  editor: {
    examples: [{ title: 'Delete project', actionLabel: 'Delete' }],
    category: 'layout',
    label: 'TianshuDangerZone',
    description: 'Destructive settings zone with hairline danger border and confirmation slot.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuDangerZone` to `pages/*.json`. */
export function TianshuDangerZonePart(props: ITianshuDangerZonePartProps) {
  const Component = TianshuDangerZone as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ title: '', ...(props as Record<string, unknown>) })}</>
}
