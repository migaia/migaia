/**
 * Shadcn stepper part (`shadcn:stepper`): the root of a multi-step flow, composed like tabs. It
 * holds the current step (`value`, counted from 1) and reports `change` with the step a user picks
 * in its `shadcn:stepper-list`. Steps and panels anywhere inside read the current step from it, so
 * metadata binds one number instead of computing a state per step.
 */
import { useId, useMemo, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { StepperContext, type IStepperContext } from '../../stepper-context.ts'

/** Layout of the step list: `horizontal` (default) or `vertical`. */
const StepperOrientation = { horizontal: 'horizontal', vertical: 'vertical' } as const

type StepperOrientation = keyof typeof StepperOrientation

/** Props accepted by `ShadcnStepper`. */
type IShadcnStepperProps = {
  readonly value?: number
  readonly linear?: boolean
  readonly orientation?: StepperOrientation
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (step: number) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnStepper',
  container: true,
  props: {
    value: 'number',
    linear: 'boolean',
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
  events: ['change'],
  eventPayloads: { change: { type: 'number' } },
  editor: {
    category: 'navigation',
    title: { zh: '步骤流程', en: 'Stepper' },
    label: 'Stepper',
    description: {
      zh: '多步骤流程的根节点：绑定当前步骤；步骤栏、步骤与面板由 shadcn:stepper-* 组合',
      en: 'Root of a multi-step flow bound to the current step; compose its list, steps and panels from shadcn:stepper-* parts.'
    },
    examples: [
      {
        value: 2,
        linear: true,
        orientation: 'horizontal',
        className: 'w-full',
        testId: 'shadcn-stepper'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Orientation written to `data-orientation`; anything but `vertical` lays out horizontally. */
function orientationOf(props: IShadcnStepperProps): StepperOrientation {
  return props.orientation === StepperOrientation.vertical
    ? StepperOrientation.vertical
    : StepperOrientation.horizontal
}

/** Current step: `value` when it is a whole number of at least 1, else step 1. */
function currentStepOf(props: IShadcnStepperProps): number {
  return typeof props.value === 'number' && Number.isInteger(props.value) && props.value >= 1
    ? props.value
    : 1
}

/** Stepper root: shares the current step with its steps and panels and reports `change`. */
export function ShadcnStepper(props: IShadcnStepperProps) {
  /** Id prefix of this stepper's step buttons and panels. */
  const baseId = useId()
  /** Current step. */
  const value = currentStepOf(props)
  /** Linear unless metadata turns it off. */
  const linear = props.linear !== false
  /** Change listener of this render. */
  const onChange = props.onChange
  /** Context value; stable while the step, flag and listener stay the same. */
  const context = useMemo<IStepperContext>(
    () => ({ value, linear, baseId, select: (step) => onChange?.(step) }),
    [value, linear, baseId, onChange]
  )
  return (
    <StepperContext.Provider value={context}>
      <div
        data-slot="stepper"
        data-orientation={orientationOf(props)}
        className={`group/stepper flex min-w-0 flex-col gap-5 ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </div>
    </StepperContext.Provider>
  )
}
