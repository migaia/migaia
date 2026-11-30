/**
 * Fine-grained Tianshu part (`shadcn:tianshu-avatar-menu`): User-level avatar popover menu with
 * theme/locale segmented controls, profile, and sign out.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuAvatarMenu } from '../../tianshu/avatar-menu.tsx'

/** Props accepted by `TianshuAvatarMenuPart`. */
type ITianshuAvatarMenuPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuAvatarMenuPart',
  props: {
    open: 'boolean',
    userName: 'string',
    userEmail: 'string',
    themeLabel: 'string',
    themeValue: 'string',
    themeOptions: 'array',
    localeLabel: 'string',
    localeValue: 'string',
    localeOptions: 'array',
    profileLabel: 'string',
    profileHref: 'string',
    signOutLabel: 'string',
    ariaLabel: 'string'
  },
  events: ['close', 'themeChange', 'localeChange', 'profileClick', 'signOut'],
  editor: {
    examples: [
      { open: false, userName: 'Alex', userEmail: 'alex@example.com', themeLabel: 'Theme' }
    ],
    category: 'layout',
    label: 'TianshuAvatarMenu',
    description:
      'User-level avatar popover menu with theme/locale segmented controls, profile, and sign out.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuAvatarMenu` to `pages/*.json`. */
export function TianshuAvatarMenuPart(props: ITianshuAvatarMenuPartProps) {
  const Component = TianshuAvatarMenu as unknown as (input: Record<string, unknown>) => ReactNode
  return (
    <>
      {Component({
        userName: '',
        themeLabel: '',
        themeValue: '',
        themeOptions: [],
        localeLabel: '',
        localeValue: '',
        localeOptions: [],
        onThemeChange: () => {},
        onLocaleChange: () => {},
        ...(props as Record<string, unknown>)
      })}
    </>
  )
}
