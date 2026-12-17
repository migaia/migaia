/**
 * Shadcn stepper step part (`shadcn:stepper-step`): one step in a `shadcn:stepper-list`. Its state
 * (complete, current, upcoming) and lock come from the enclosing `shadcn:stepper`; every step after
 * the first draws the connector from the previous step, filled once reached.
 */
import { CheckIcon } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import {
  StepState,
  stepButtonId,
  stepPanelId,
  stepLocked,
  stepStateOf,
  useStepper
} from '../../stepper-context.ts'

/** Value of `aria-current` on the current step, as WAI-ARIA defines it for step indicators. */
const ARIA_CURRENT_STEP = 'step'

/** Props accepted by `ShadcnStepperStep`. */
type IShadcnStepperStepProps = {
  readonly step?: number
  readonly label?: string
  readonly description?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnStepperStep',
  props: {
    step: 'number',
    label: 'string',
    description: 'string',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:stepper', props: { value: 2 } },
        { part: 'shadcn:stepper-list', props: { ariaLabel: 'Steps' } }
      ]
    },
    category: 'navigation',
    title: { zh: '步骤项', en: 'Stepper step' },
    label: 'Stepper step',
    description: {
      zh: '步骤栏中的一步：状态由所在步骤流程决定，并用连线接上前一步',
      en: 'One step of a stepper list; its state comes from the stepper and a connector joins it to the previous step.'
    },
    examples: [
      {
        step: 2,
        label: { zh: '名称', en: 'Name' },
        description: { zh: '项目标识', en: 'Project id' },
        disabled: false,
        className: 'pr-1',
        testId: 'shadcn-stepper-step'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** One step: connector from the previous step (not on step 1), then the step button. */
export function ShadcnStepperStep(props: IShadcnStepperStepProps) {
  /** Enclosing stepper. */
  const stepper = useStepper()
  /** Number of this step. */
  const step = props.step ?? 1
  /** Position of this step relative to the current one. */
  const state = stepStateOf(step, stepper.value)
  return (
    <div
      role="listitem"
      data-slot="stepper-item"
      data-state={state}
      className={`group/step flex min-w-0 items-center ${step > 1 ? 'flex-1' : 'flex-none'} group-data-[orientation=vertical]/stepper:flex-col group-data-[orientation=vertical]/stepper:items-start`}
    >
      {step > 1 ? (
        <span
          aria-hidden="true"
          data-slot="stepper-separator"
          data-state={step <= stepper.value ? StepState.complete : StepState.upcoming}
          className="mx-2 h-px min-w-6 flex-1 bg-border transition-colors data-[state=complete]:bg-primary group-data-[orientation=vertical]/stepper:mx-0 group-data-[orientation=vertical]/stepper:ml-[1.125rem] group-data-[orientation=vertical]/stepper:h-5 group-data-[orientation=vertical]/stepper:w-px group-data-[orientation=vertical]/stepper:min-w-0 group-data-[orientation=vertical]/stepper:flex-none"
        />
      ) : null}
      <button
        type="button"
        id={stepButtonId(stepper.baseId, step)}
        aria-controls={stepPanelId(stepper.baseId, step)}
        data-slot="stepper-step"
        data-state={state}
        aria-current={state === StepState.current ? ARIA_CURRENT_STEP : undefined}
        disabled={stepLocked(step, props.disabled === true, stepper)}
        className={`flex min-h-9 shrink-0 items-center gap-2 rounded-md px-1 text-left outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 enabled:cursor-pointer disabled:cursor-not-allowed ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
        onClick={() => {
          if (state !== StepState.current) stepper.select(step)
        }}
      >
        <span
          data-slot="stepper-indicator"
          className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold text-muted-foreground transition-colors group-data-[state=complete]/step:border-primary group-data-[state=complete]/step:bg-primary/10 group-data-[state=complete]/step:text-primary group-data-[state=current]/step:border-primary group-data-[state=current]/step:bg-primary group-data-[state=current]/step:text-primary-foreground"
        >
          <CheckIcon
            data-slot="stepper-check"
            aria-hidden="true"
            className="hidden size-4 group-data-[state=complete]/step:block"
          />
          <span data-slot="stepper-number" className="group-data-[state=complete]/step:hidden">
            {step}
          </span>
        </span>
        <span className="flex min-w-0 flex-col">
          <span
            data-slot="stepper-label"
            className="whitespace-nowrap text-sm font-medium text-muted-foreground group-data-[state=complete]/step:text-foreground group-data-[state=current]/step:text-foreground"
          >
            {props.label}
          </span>
          <span
            data-slot="stepper-description"
            className="whitespace-nowrap text-xs text-muted-foreground empty:hidden"
          >
            {props.description}
          </span>
        </span>
      </button>
    </div>
  )
}
