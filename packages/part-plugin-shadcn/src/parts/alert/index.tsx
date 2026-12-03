/**
 * Shared shadcn Alert part (`shadcn:alert`) displaying inline status callouts with title,
 * description, or children.
 */
import type { ReactNode } from 'react'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Allowed shadcn alert visual variants. */
type IAlertVariant = 'default' | 'destructive'

/** Props accepted by `ShadcnAlert`. */
type IShadcnAlertProps = {
  readonly title?: string
  readonly description?: string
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
    title: 'string',
    description: 'string',
    variant: {
      type: 'string',
      options: ['default', 'destructive'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        destructive: { zh: '危险', en: 'Destructive' }
      }
    },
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
        title: { zh: '温馨提示', en: 'Heads up' },
        description: { zh: '更改将立即生效。', en: 'Changes apply immediately.' },
        variant: 'default'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Alert banner rendering optional title, description, and nested child content. */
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
      {props.title ? <AlertTitle>{props.title}</AlertTitle> : null}
      {props.description ? <AlertDescription>{props.description}</AlertDescription> : null}
      {props.children}
    </Alert>
  )
}
