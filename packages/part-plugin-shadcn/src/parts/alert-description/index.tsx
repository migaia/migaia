/** Shadcn alert description part (`shadcn:alert-description`): supporting text of an alert. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { AlertDescription } from '../../ui/alert.tsx'

/** Props accepted by `ShadcnAlertDescription`. */
type IShadcnAlertDescriptionProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnAlertDescription',
  marker: 'attrs',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '提示说明', en: 'Alert description' },
    label: 'Alert description',
    description: { zh: '提示框标题下的说明文字', en: 'Supporting text of an alert.' },
    examples: [
      {
        text: { zh: '请稍后重试', en: 'Try again later' },
        className: 'text-sm',
        testId: 'shadcn-alert-description'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Supporting text of an alert. */
export function ShadcnAlertDescription(props: IShadcnAlertDescriptionProps) {
  return (
    <AlertDescription
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </AlertDescription>
  )
}
