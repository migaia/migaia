/**
 * Fine-grained Tianshu part (`shadcn:tianshu-settings-section`): Two-column settings section (280px
 * description column + form controls column).
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuSettingsSection } from '../../tianshu/settings.tsx'

/** Props accepted by `TianshuSettingsSectionPart`. */
type ITianshuSettingsSectionPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuSettingsSectionPart',
  container: true,
  props: { title: 'string', description: 'string', danger: 'boolean' },
  events: [],
  editor: {
    examples: [{ title: 'General', description: 'Basic workspace settings.' }],
    category: 'layout',
    label: 'TianshuSettingsSection',
    description: 'Two-column settings section (280px description column + form controls column).'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuSettingsSection` to `pages/*.json`. */
export function TianshuSettingsSectionPart(props: ITianshuSettingsSectionPartProps) {
  const Component = TianshuSettingsSection as unknown as (
    input: Record<string, unknown>
  ) => ReactNode
  return <>{Component({ title: '', ...(props as Record<string, unknown>) })}</>
}
