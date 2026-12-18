/**
 * Shadcn link button part (`shadcn:link-button`): a link styled as a shadcn button that opens
 * `href` in a new tab without passing the opener.
 */
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import type { IButtonSize, IButtonVariant } from '../../button-options.ts'

/** Props accepted by `ShadcnLinkButton`. */
type IShadcnLinkButtonProps = {
  readonly label?: string
  readonly href?: string
  readonly variant?: IButtonVariant
  readonly size?: IButtonSize
  readonly title?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:menu-row'],
  component: 'ShadcnLinkButton',
  marker: 'attrs',
  props: {
    label: 'string',
    href: 'string',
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
    title: 'string',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'navigation',
    title: { zh: '链接按钮', en: 'Link button' },
    label: 'Link button',
    description: {
      zh: '按钮样式的外部链接，在新标签页打开',
      en: 'External link styled as a button, opened in a new tab.'
    },
    examples: [
      {
        label: { zh: '查看文档', en: 'Open docs' },
        href: 'https://example.com/docs',
        variant: 'outline',
        size: 'sm',
        title: { zh: '在新标签页打开', en: 'Opens in a new tab' },
        className: 'min-w-20',
        testId: 'shadcn-link-button'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Anchor in shadcn button styles opening `href` in a new tab. */
export function ShadcnLinkButton(props: IShadcnLinkButtonProps) {
  return (
    <Button
      variant={props.variant ?? 'default'}
      size={props.size ?? 'default'}
      title={props.title}
      className={props.className}
      asChild
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      style={props.style}
    >
      <a href={props.href} target="_blank" rel="noreferrer">
        {props.label}
      </a>
    </Button>
  )
}
