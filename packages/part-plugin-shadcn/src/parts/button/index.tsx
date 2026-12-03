/**
 * Shared shadcn Button part (`shadcn:button`) supporting press events, links, and optional
 * tooltips.
 */
import { Button } from '../../ui/button.tsx'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../../ui/tooltip.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Allowed shadcn button visual variants. */
type IButtonVariant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'

/** Allowed shadcn button sizes. */
type IButtonSize = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg'

/** Props accepted by `ShadcnButton`. */
type IShadcnButtonProps = {
  readonly label?: string
  readonly variant?: IButtonVariant
  readonly size?: IButtonSize
  readonly disabled?: boolean
  readonly title?: string
  readonly href?: string
  readonly tooltip?: string
  readonly testId?: string
  readonly onPress?: () => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Slot and Tooltip', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnButton',
  marker: 'attrs',
  props: {
    label: 'string',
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
    href: 'string',
    tooltip: 'string',
    testId: 'string'
  },
  events: ['press'],
  editor: {
    category: 'form',
    title: { zh: '按钮', en: 'Button' },
    label: 'Button',
    description: {
      zh: '触发提交、跳转或交互动作的按钮',
      en: 'Action trigger button supporting variants, sizes, links, and tooltips.'
    },
    examples: [
      { label: { zh: '保存', en: 'Save' }, variant: 'default' },
      {
        size: 'default',
        disabled: true,
        title: { zh: '示例', en: 'Sample' },
        href: 'href',
        tooltip: 'tooltip',
        testId: 'shadcn-button'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Button wrapper emitting `press`, supporting external `href` and optional `tooltip`. */
export function ShadcnButton(props: IShadcnButtonProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Rendered button or link-wrapped button element. */
  const buttonEl = props.href ? (
    <Button
      variant={props.variant ?? 'default'}
      size={props.size ?? 'default'}
      title={props.title}
      className={props.className}
      asChild
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
    >
      <a href={props.href} target="_blank" rel="noreferrer">
        {props.label}
      </a>
    </Button>
  ) : (
    <Button
      variant={props.variant ?? 'default'}
      size={props.size ?? 'default'}
      disabled={props.disabled}
      title={props.title}
      className={props.className}
      onClick={() => props.onPress?.()}
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
    >
      {props.label}
    </Button>
  )

  if (!props.tooltip) return buttonEl
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          {props.disabled ? <span className="inline-flex">{buttonEl}</span> : buttonEl}
        </TooltipTrigger>
        <TooltipContent side="bottom">{props.tooltip}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
