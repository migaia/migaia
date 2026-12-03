/**
 * Polite live region part (`shadcn:live-region`): announces a status or error summary to screen
 * readers. Typically bound to `{ "$form": "announcement" }` inside a form.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnLiveRegion`. */
type IShadcnLiveRegionProps = {
  readonly message?: string
  readonly tone?: 'status' | 'error'
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnLiveRegion',
  props: {
    message: 'string',
    tone: { type: 'string', options: ['status', 'error'] },
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'feedback',
    title: { zh: '播报区域', en: 'Live Region' },
    label: 'Live region',
    description: {
      zh: '面向屏幕阅读器的无障碍动态播报区',
      en: 'Screen-reader live region (role=alert for errors, role=status otherwise); empty while there is nothing to say.'
    },
    examples: [
      {
        testId: 'shadcn-live-region',
        message: { zh: '发现 2 项校验错误', en: '2 validation errors' },
        tone: 'error'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Always-mounted live region so assistive technology hears updates; styled only while it has a
 * message.
 */
export function ShadcnLiveRegion(props: IShadcnLiveRegionProps) {
  /** True for error announcements, which use `role="alert"`. */
  const isError = props.tone === 'error'
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Visual classes applied only while a message is present. */
  const visual = props.message
    ? isError
      ? 'rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive'
      : 'text-xs text-muted-foreground'
    : 'sr-only'
  return (
    <div
      {...(props.attrs as object)}
      {...testAttr}
      role={isError ? 'alert' : 'status'}
      aria-live="polite"
      aria-atomic="true"
      style={props.style}
      className={`${visual} ${props.className ?? ''}`}
    >
      {props.message ?? ''}
    </div>
  )
}
