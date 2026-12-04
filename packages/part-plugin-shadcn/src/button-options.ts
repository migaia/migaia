/**
 * Variant and size types of `shadcn:button` and `shadcn:link-button`. Both parts render the same
 * shadcn button styles; each declares the option list in its own literal config, which the host
 * reads statically.
 */

/** Allowed shadcn button visual variants. */
export type IButtonVariant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'

/** Allowed shadcn button sizes. */
export type IButtonSize =
  | 'default'
  | 'xs'
  | 'sm'
  | 'lg'
  | 'icon'
  | 'icon-xs'
  | 'icon-sm'
  | 'icon-lg'
