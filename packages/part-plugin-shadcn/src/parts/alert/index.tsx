/**
 * Shared shadcn Alert part (`shadcn:alert`): an inline status callout. Metadata composes its
 * `shadcn:alert-title` and `shadcn:alert-description` parts inside it.
 */
import type { ReactNode } from 'react'
import { Alert } from '../../ui/alert.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Allowed shadcn alert visual variants. */
type IAlertVariant = 'default' | 'destructive'

/** Props accepted by `ShadcnAlert`. */
type IShadcnAlertProps = {
  readonly variant?: IAlertVariant
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnAlert',
  marker: 'attrs',
  container: true,
  props: {
    variant: {
      type: 'string',
      options: ['default', 'destructive'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        destructive: { zh: '危险', en: 'Destructive' }
      }
    },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '提示横幅', en: 'Alert' },
    label: 'Alert',
    description: {
      zh: '用于展示重要提示与状态信息的横幅',
      en: 'Inline callout banner for notices, warnings, and destructive errors.'
    },
    examples: [
      {
        testId: 'shadcn-alert',
        variant: 'default',
        className: 'max-w-md'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Alert banner around the title, description and content metadata composes. */
export function ShadcnAlert(props: IShadcnAlertProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <Alert
      variant={props.variant ?? 'default'}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {props.children}
    </Alert>
  )
}
