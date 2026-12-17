/**
 * Shadcn stepper list part (`shadcn:stepper-list`): the named navigation that shows the steps of
 * the enclosing `shadcn:stepper`. Metadata composes one `shadcn:stepper-step` per step inside it,
 * usually from a template; the list draws no connectors itself, each step joins the previous one.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnStepperList`. */
type IShadcnStepperListProps = {
  readonly ariaLabel?: string
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnStepperList',
  container: true,
  props: { ariaLabel: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:stepper', props: { value: 1 } }] },
    category: 'navigation',
    title: { zh: '步骤栏', en: 'Stepper list' },
    label: 'Stepper list',
    description: {
      zh: '步骤流程的导航栏，按步骤放置步骤项',
      en: 'Navigation of a stepper; holds one stepper step per step.'
    },
    examples: [
      {
        ariaLabel: { zh: '创建进度', en: 'Progress' },
        className: 'w-full',
        testId: 'shadcn-stepper-list'
      }
    ],
    dropConstraints: { accepts: ['shadcn:stepper-step'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Named navigation with a list role. Platform node wrappers sit between the list and its steps, so
 * the list uses ARIA roles on plain elements instead of `ol > li`, which the wrappers would break.
 */
export function ShadcnStepperList(props: IShadcnStepperListProps) {
  return (
    <nav
      aria-label={props.ariaLabel}
      data-slot="stepper-list"
      className={`min-w-0 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <div
        role="list"
        className="flex w-full items-center group-data-[orientation=vertical]/stepper:flex-col group-data-[orientation=vertical]/stepper:items-stretch"
      >
        {props.children}
      </div>
    </nav>
  )
}
