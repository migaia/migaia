/**
 * Layout scale of `shadcn:stack`: the Tailwind classes for each direction, alignment,
 * justification, gap and padding key, plus the inline style for gap and padding values off that
 * scale. The class names stay literal and the file stays under `ui/`, one of the folders the theme
 * and the production build scan, so Tailwind emits a rule for every scale class.
 */
import type { CSSProperties } from 'react'

/** Allowed stack flex directions. */
export type IStackDirection = 'row' | 'column'

/** Allowed stack cross-axis alignment values. */
export type IStackAlign = 'start' | 'center' | 'end' | 'stretch' | 'baseline'

/** Allowed stack main-axis justification values. */
export type IStackJustify = 'start' | 'center' | 'end' | 'between' | 'around' | 'evenly'

/** Tailwind classes for stack gap scale keys. */
export const GAP_CLASSES: Readonly<Record<string, string>> = {
  '0': 'gap-0',
  '1': 'gap-1',
  '1.5': 'gap-1.5',
  '2': 'gap-2',
  '3': 'gap-3',
  '4': 'gap-4',
  '6': 'gap-6',
  '8': 'gap-8'
}

/** Tailwind classes for stack cross-axis alignment. */
export const ALIGN_CLASSES: Readonly<Record<IStackAlign, string>> = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch',
  baseline: 'items-baseline'
}

/** Tailwind classes for stack main-axis justification. */
export const JUSTIFY_CLASSES: Readonly<Record<IStackJustify, string>> = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
  between: 'justify-between',
  around: 'justify-around',
  evenly: 'justify-evenly'
}

/** Tailwind classes for stack padding scale keys. */
export const PADDING_CLASSES: Readonly<Record<string, string>> = {
  '0': 'p-0',
  '1': 'p-1',
  '2': 'p-2',
  '3': 'p-3',
  '4': 'p-4',
  '6': 'p-6'
}

/**
 * Computes merged inline style when custom `gap` or `padding` values fall outside the Tailwind
 * scale map.
 */
export function buildStackStyle(
  base: CSSProperties | undefined,
  gapKey: string | undefined,
  paddingKey: string | undefined
): CSSProperties | undefined {
  /** Whether gap needs an inline CSS fallback. */
  const customGap = gapKey !== undefined && !Object.hasOwn(GAP_CLASSES, gapKey)
  /** Whether padding needs an inline CSS fallback. */
  const customPadding = paddingKey !== undefined && !Object.hasOwn(PADDING_CLASSES, paddingKey)
  if (!customGap && !customPadding) return base
  return {
    ...base,
    ...(customGap ? { gap: gapKey } : undefined),
    ...(customPadding ? { padding: paddingKey } : undefined)
  }
}

/** Elements a stack may render as: a plain box or one of the landmark sections. */
export const STACK_ELEMENTS = {
  div: 'div',
  header: 'header',
  nav: 'nav',
  section: 'section',
  footer: 'footer',
  aside: 'aside',
  main: 'main'
} as const

export type IStackElement = keyof typeof STACK_ELEMENTS
