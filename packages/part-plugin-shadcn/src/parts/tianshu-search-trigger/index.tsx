/**
 * Atomic Tianshu command-palette search trigger (`shadcn:tianshu-search-trigger`): Single unified
 * search input trigger with magnifying glass icon, placeholder, and inline `⌘K` kbd shortcut hint.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `TianshuSearchTriggerPart`. */
type ITianshuSearchTriggerProps = {
  readonly placeholder?: string
  readonly shortcut?: string
  readonly testId?: string
  readonly onPress?: () => void
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuSearchTriggerPart',
  props: {
    placeholder: 'string',
    shortcut: 'string',
    testId: 'string'
  },
  events: ['press'],
  editor: {
    examples: [{ placeholder: 'Jump to project or material…' }],
    category: 'navigation',
    label: 'TianshuSearchTrigger',
    description: 'Search input trigger with inline keyboard shortcut badge.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Atomic search trigger button with inline shortcut badge. */
export function TianshuSearchTriggerPart(props: ITianshuSearchTriggerProps) {
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <button
      type="button"
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={props.className ? `ts-search ${props.className}` : 'ts-search'}
      aria-label={props.placeholder}
      onClick={() => props.onPress?.()}
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <span className="truncate">{props.placeholder}</span>
      {props.shortcut !== undefined ? <kbd className="ts-kbd">{props.shortcut}</kbd> : null}
    </button>
  )
}
