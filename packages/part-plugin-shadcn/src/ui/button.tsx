import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../lib/utils.ts'
import * as Slot from '@radix-ui/react-slot'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-[var(--r-ctl)] border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:cursor-not-allowed disabled:bg-[var(--surface-2)] disabled:text-[var(--text-2)] disabled:border-[var(--line-soft)] disabled:opacity-40 disabled:active:translate-y-0 disabled:hover:bg-[var(--surface-2)] disabled:hover:text-[var(--text-2)] disabled:hover:border-[var(--line-soft)] aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:bg-[var(--btn-primary-bg-hover)] hover:text-[var(--btn-primary-fg)] active:bg-[var(--btn-primary-bg-active)] active:text-[var(--btn-primary-fg)]',
        outline:
          'border-border bg-card text-foreground hover:bg-secondary hover:text-foreground active:bg-[color-mix(in_oklch,var(--surface-2)_85%,var(--text))] aria-expanded:bg-secondary aria-expanded:text-foreground',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--surface-2)_88%,var(--text))] hover:text-foreground active:bg-[color-mix(in_oklch,var(--surface-2)_80%,var(--text))] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground',
        ghost:
          'bg-transparent text-[var(--text-2)] hover:bg-secondary hover:text-foreground active:bg-[color-mix(in_oklch,var(--surface-2)_85%,var(--text))] active:text-foreground aria-expanded:bg-secondary aria-expanded:text-foreground',
        destructive:
          'border-[color-mix(in_oklch,var(--danger)_60%,transparent)] bg-transparent text-destructive hover:border-destructive hover:bg-[color-mix(in_oklch,var(--danger)_8%,var(--surface))] hover:text-[color-mix(in_oklch,var(--danger)_88%,var(--text))] active:bg-[color-mix(in_oklch,var(--danger)_14%,var(--surface))] active:text-[color-mix(in_oklch,var(--danger)_82%,var(--text))] focus-visible:border-destructive/60 focus-visible:ring-destructive/25',
        link: 'text-[var(--indigo)] underline-offset-4 hover:underline'
      },
      size: {
        default:
          'h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        icon: 'size-8',
        'icon-xs':
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        'icon-sm':
          'size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg',
        'icon-lg': 'size-9'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : 'button'

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
