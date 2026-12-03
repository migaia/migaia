/** Shadcn alert title part (`shadcn:alert-title`): heading text of an alert. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { AlertTitle } from '../../ui/alert.tsx'

/** Props accepted by `ShadcnAlertTitle`. */
type IShadcnAlertTitleProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnAlertTitle',
  marker: 'attrs',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '提示标题', en: 'Alert title' },
    label: 'Alert title',
    description: { zh: '提示框的标题文字', en: 'Heading text of an alert.' },
    examples: [
      {
        text: { zh: '保存失败', en: 'Save failed' },
        className: 'font-semibold',
        testId: 'shadcn-alert-title'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Heading text of an alert. */
export function ShadcnAlertTitle(props: IShadcnAlertTitleProps) {
  return (
    <AlertTitle
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </AlertTitle>
  )
}
