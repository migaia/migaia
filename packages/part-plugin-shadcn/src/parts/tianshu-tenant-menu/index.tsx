/**
 * Fine-grained Tianshu part (`shadcn:tianshu-tenant-menu`): Tenant switcher and tenant-level
 * navigation popover menu.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuTenantMenu } from '../../tianshu/tenant-menu.tsx'

/** Props accepted by `TianshuTenantMenuPart`. */
type ITianshuTenantMenuPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuTenantMenuPart',
  props: {
    open: 'boolean',
    switchSectionLabel: 'string',
    tenants: 'array',
    createTenantLabel: 'string',
    currentTenantLabel: 'string',
    tenantPages: 'array',
    ariaLabel: 'string'
  },
  events: ['close', 'createTenant'],
  editor: {
    examples: [
      {
        open: false,
        switchSectionLabel: 'Switch organization',
        currentTenantLabel: 'Acme',
        tenants: []
      }
    ],
    category: 'layout',
    label: 'TianshuTenantMenu',
    description: 'Tenant switcher and tenant-level navigation popover menu.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuTenantMenu` to `pages/*.json`. */
export function TianshuTenantMenuPart(props: ITianshuTenantMenuPartProps) {
  const Component = TianshuTenantMenu as unknown as (input: Record<string, unknown>) => ReactNode
  return (
    <>
      {Component({
        switchSectionLabel: '',
        tenants: [],
        tenantPages: [],
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
