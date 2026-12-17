/**
 * Shadcn stepper part (`shadcn:stepper`): the progress header of a multi-step flow, a named
 * navigation list. Metadata composes one `shadcn:stepper-step` per step, usually from a template
 * over rows a derive computes with each step's number, state and whether it may be entered; the
 * container holds no ordering logic.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Layout of the step list: a row with connectors between steps, or a column. */
const StepperOrientation = { horizontal: 'horizontal', vertical: 'vertical' } as const

type StepperOrientation = keyof typeof StepperOrientation

/** Props accepted by `ShadcnStepper`. */
type IShadcnStepperProps = {
  readonly ariaLabel?: string
  readonly orientation?: StepperOrientation
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnStepper',
  container: true,
  props: {
    ariaLabel: 'string',
    orientation: {
      type: 'string',
      options: ['horizontal', 'vertical'],
      optionLabels: {
        horizontal: { zh: '水平', en: 'Horizontal' },
        vertical: { zh: '垂直', en: 'Vertical' }
      }
    },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'navigation',
    title: { zh: '步骤条', en: 'Stepper' },
    label: 'Stepper',
    description: {
      zh: '多步骤流程的进度导航，由元数据按步骤组合步骤项',
      en: 'Progress navigation of a multi-step flow; metadata composes one stepper step per step.'
    },
    examples: [
      {
        ariaLabel: { zh: '创建进度', en: 'Progress' },
        orientation: 'horizontal',
        className: 'w-full max-w-xl',
        testId: 'shadcn-stepper'
      }
    ],
    dropConstraints: { accepts: ['shadcn:stepper-step'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Orientation written to `data-orientation`; anything but `vertical` lays steps in a row. */
function orientationOf(props: IShadcnStepperProps): StepperOrientation {
  return props.orientation === StepperOrientation.vertical
    ? StepperOrientation.vertical
    : StepperOrientation.horizontal
}

/**
 * Navigation landmark around the composed steps. Steps read the layout from `data-orientation`
 * through the `group/stepper` Tailwind group.
 */
export function ShadcnStepper(props: IShadcnStepperProps) {
  return (
    <nav
      aria-label={props.ariaLabel}
      data-slot="stepper"
      data-orientation={orientationOf(props)}
      className={`group/stepper ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <ol className="flex w-full items-center gap-2 group-data-[orientation=vertical]/stepper:flex-col group-data-[orientation=vertical]/stepper:items-stretch">
        {props.children}
      </ol>
    </nav>
  )
}
