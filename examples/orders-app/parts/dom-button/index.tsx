import type { MouseEvent } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type IRootProps } from '@migaia/part-host'

/**
 * Props accepted by `DomButton`, forwarding the native React `MouseEvent` for exact modifier
 * checks.
 */
type IDomButtonProps = {
  readonly label?: string
  readonly variant?: 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'
  readonly size?: 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg'
  readonly disabled?: boolean
  readonly testId?: string
  readonly onClick?: (event: MouseEvent<HTMLButtonElement>) => void
} & IRootProps

export default definePart({
  component: 'DomButton',
  props: {
    label: 'string',
    variant: {
      type: 'string',
      options: ['default', 'outline', 'secondary', 'ghost', 'destructive', 'link']
    },
    size: {
      type: 'string',
      options: ['default', 'xs', 'sm', 'lg', 'icon', 'icon-xs', 'icon-sm', 'icon-lg']
    },
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['click']
})

/**
 * Native-event button part forwarding `onClick` with the full `MouseEvent` for `exact` modifier
 * filtering.
 */
export function DomButton(props: IDomButtonProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <Button
      type="button"
      variant={props.variant ?? 'default'}
      size={props.size ?? 'default'}
      disabled={props.disabled}
      className={props.className}
      onClick={props.onClick}
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
    >
      {props.label}
    </Button>
  )
}
