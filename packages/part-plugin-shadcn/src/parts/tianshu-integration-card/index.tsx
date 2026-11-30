/**
 * Fine-grained Tianshu part (`shadcn:tianshu-integration-card`): platform/project integration
 * registry card.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuIntegrationCard } from '../../tianshu/integration-card.tsx'

type ITianshuIntegrationCardPartProps = Readonly<Record<string, unknown>> & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuIntegrationCardPart',
  props: {
    name: 'string',
    category: 'string',
    version: 'string',
    statusLabel: 'string',
    statusTone: 'string',
    packages: 'array',
    usedByLabel: 'string',
    enabled: 'boolean',
    toggleLabel: 'string',
    disabled: 'boolean',
    disabledReason: 'string',
    configureLabel: 'string'
  },
  events: ['toggle', 'configure'],
  editor: {
    examples: [{ name: 'shadcn', version: '4.23', status: 'enabled' }],
    category: 'data',
    label: 'TianshuIntegrationCard',
    description: 'Platform/project integration registry card with enable/disable and status tag.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuIntegrationCard` to `pages/*.json`. */
export function TianshuIntegrationCardPart(props: ITianshuIntegrationCardPartProps) {
  const Component = TianshuIntegrationCard as unknown as (
    input: Record<string, unknown>
  ) => ReactNode
  return (
    <>
      {Component({
        name: '',
        category: '',
        version: '',
        statusLabel: '',
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
