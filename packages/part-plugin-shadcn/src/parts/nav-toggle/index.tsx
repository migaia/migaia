/**
 * Shadcn nav toggle part (`shadcn:nav-toggle`): a side-navigation row that opens and closes the
 * group of rows under it. It shows a glyph, a label and a chevron that turns when the group is
 * open, states `aria-expanded`, and reports `press`; metadata owns the open state and shows the
 * group's rows with `when`.
 */
import { ChevronRight } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { NavItemBody } from '../../nav-item-body.tsx'

/** Props accepted by `ShadcnNavToggle`. */
type IShadcnNavToggleProps = {
  readonly label?: string
  readonly icon?: string
  /** Whether the group under the row is open. */
  readonly expanded?: boolean
  readonly ariaLabel?: string
  readonly testId?: string
  readonly onPress?: () => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:side-nav'],
  component: 'ShadcnNavToggle',
  props: {
    label: 'string',
    icon: {
      type: 'string',
      options: [
        'search',
        'chevrons',
        'close',
        'undo',
        'redo',
        'info',
        'plus',
        'trash',
        'back',
        'dashboard',
        'users',
        'sliders',
        'palette',
        'logic',
        'layout',
        'languages',
        'audit',
        'settings',
        'projects',
        'map',
        'box',
        'package',
        'database',
        'rocket',
        'history',
        'org',
        'user',
        'shield',
        'logout',
        'open',
        'panel'
      ]
    },
    expanded: 'boolean',
    ariaLabel: 'string',
    className: 'string',
    testId: 'string'
  },
  events: ['press'],
  eventPayloads: { press: { type: 'shape', fields: {} } },
  editor: {
    category: 'navigation',
    title: { zh: '导航分组', en: 'Nav group' },
    label: 'Nav group',
    description: {
      zh: '侧边导航中展开收起一组子项的一行',
      en: 'A side-navigation row that opens and closes a group of rows.'
    },
    examples: [
      {
        label: { zh: '主题与预设', en: 'Themes and presets' },
        icon: 'palette',
        expanded: true,
        ariaLabel: { zh: '主题与预设', en: 'Themes and presets' },
        className: 'w-56',
        testId: 'shadcn-nav-toggle'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** A navigation row opening and closing its group. */
export function ShadcnNavToggle(props: IShadcnNavToggleProps) {
  return (
    <button
      type="button"
      data-slot="nav-toggle"
      aria-expanded={Boolean(props.expanded)}
      aria-label={props.ariaLabel}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => props.onPress?.()}
    >
      <NavItemBody icon={props.icon} label={props.label} />
      <ChevronRight data-slot="nav-item-chevron" aria-hidden="true" />
    </button>
  )
}
