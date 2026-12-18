/**
 * Shadcn button part (`shadcn:button`): an action button reporting `press`, showing its `icon`
 * glyph before its label; composed children such as a kbd follow the label. A button with only an
 * icon and a label owns no nodes, so its address names the button itself. A link styled as a button
 * is `shadcn:link-button`; a hint on hover is a `shadcn:tooltip` composition around it.
 */
import type { ReactNode } from 'react'
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { iconGlyph } from '../../icon-glyphs.ts'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import type { IButtonSize, IButtonVariant } from '../../button-options.ts'

/** Props accepted by `ShadcnButton`. */
type IShadcnButtonProps = {
  readonly label?: string
  /** Name of the glyph (one of the `shadcn:icon` names) shown before the label. */
  readonly icon?: string
  readonly variant?: IButtonVariant
  readonly size?: IButtonSize
  readonly disabled?: boolean
  readonly title?: string
  readonly testId?: string
  readonly onPress?: () => void
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:menu-row'],
  component: 'ShadcnButton',
  container: true,
  marker: 'attrs',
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
    variant: {
      type: 'string',
      options: ['default', 'outline', 'secondary', 'ghost', 'destructive', 'link'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        outline: { zh: '描边', en: 'Outline' },
        secondary: { zh: '次要', en: 'Secondary' },
        ghost: { zh: '幽灵', en: 'Ghost' },
        destructive: { zh: '危险', en: 'Destructive' },
        link: { zh: '链接', en: 'Link' }
      }
    },
    size: {
      type: 'string',
      options: ['default', 'xs', 'sm', 'lg', 'icon', 'icon-xs', 'icon-sm', 'icon-lg'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        xs: { zh: '极小', en: 'Extra small' },
        sm: { zh: '小', en: 'Small' },
        lg: { zh: '大', en: 'Large' },
        icon: { zh: '图标', en: 'Icon' },
        'icon-xs': { zh: '极小图标', en: 'Icon XS' },
        'icon-sm': { zh: '小图标', en: 'Icon SM' },
        'icon-lg': { zh: '大图标', en: 'Icon LG' }
      }
    },
    disabled: 'boolean',
    title: 'string',
    className: 'string',
    testId: 'string'
  },
  events: ['press'],
  editor: {
    category: 'form',
    title: { zh: '按钮', en: 'Button' },
    label: 'Button',
    description: {
      zh: '触发提交或交互动作的按钮',
      en: 'Action button reporting press, in the shadcn variants and sizes.'
    },
    examples: [
      {
        label: { zh: '保存', en: 'Save' },
        icon: 'undo',
        variant: 'default',
        size: 'default',
        disabled: false,
        title: { zh: '保存更改', en: 'Save changes' },
        className: 'min-w-20',
        testId: 'shadcn-button'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shadcn button showing its icon, `label`, then its composed children, and reporting `press`. */
export function ShadcnButton(props: IShadcnButtonProps) {
  /** Glyph shown before the label; renders nothing without an icon. */
  const Glyph = iconGlyph(props.icon)
  return (
    <Button
      variant={props.variant ?? 'default'}
      size={props.size ?? 'default'}
      disabled={props.disabled}
      title={props.title}
      className={props.className}
      onClick={() => props.onPress?.()}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      style={props.style}
    >
      <Glyph data-slot="icon" aria-hidden="true" />
      {props.label}
      {props.children}
    </Button>
  )
}
