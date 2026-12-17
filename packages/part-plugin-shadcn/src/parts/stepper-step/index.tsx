/**
 * Shadcn stepper step part (`shadcn:stepper-step`): one step inside a `shadcn:stepper`, purely
 * presentational. Metadata gives it its number, label, `state` and `disabled`; the step shows a
 * check mark while complete, carries `aria-current="step"` while current, and reports `press` only
 * when it is neither disabled nor current. The connector after the last step is hidden by CSS.
 */
import { CheckIcon } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/**
 * Position of the step in the flow, written to `data-state` for styling: `complete` before the
 * current step, `current` for it, `upcoming` after it.
 */
const StepState = { complete: 'complete', current: 'current', upcoming: 'upcoming' } as const

type StepState = keyof typeof StepState

/** Value of `aria-current` on the current step, as WAI-ARIA defines it for step indicators. */
const ARIA_CURRENT_STEP = 'step'

/** Props accepted by `ShadcnStepperStep`. */
type IShadcnStepperStepProps = {
  readonly index?: number
  readonly label?: string
  readonly description?: string
  readonly state?: StepState
  readonly disabled?: boolean
  readonly testId?: string
  readonly onPress?: () => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnStepperStep',
  props: {
    index: 'number',
    label: 'string',
    description: 'string',
    state: {
      type: 'string',
      options: ['complete', 'current', 'upcoming'],
      optionLabels: {
        complete: { zh: '已完成', en: 'Complete' },
        current: { zh: '当前', en: 'Current' },
        upcoming: { zh: '未开始', en: 'Upcoming' }
      }
    },
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['press'],
  editor: {
    preview: { parents: [{ part: 'shadcn:stepper', props: { ariaLabel: 'Steps' } }] },
    category: 'navigation',
    title: { zh: '步骤项', en: 'Stepper step' },
    label: 'Stepper step',
    description: {
      zh: '步骤条中的一步：显示序号或对勾，非当前且未禁用时点击上报 press',
      en: 'One step of a stepper; shows its number or a check and reports press unless current or disabled.'
    },
    examples: [
      {
        index: 2,
        label: { zh: '名称', en: 'Name' },
        description: { zh: '项目标识', en: 'Project id' },
        state: 'current',
        disabled: false,
        className: 'min-w-32',
        testId: 'shadcn-stepper-step'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** State written to `data-state`; an unset or unknown state renders as upcoming. */
function stateOf(props: IShadcnStepperStepProps): StepState {
  return props.state !== undefined && Object.hasOwn(StepState, props.state)
    ? props.state
    : StepState.upcoming
}

/** Reports `press` unless the step is current; a disabled button never receives the click. */
function pressStep(props: IShadcnStepperStepProps): void {
  if (stateOf(props) !== StepState.current) props.onPress?.()
}

/** One step row: the step button (indicator and texts) followed by the connector line. */
export function ShadcnStepperStep(props: IShadcnStepperStepProps) {
  /** Effective state of the step. */
  const state = stateOf(props)
  return (
    <li
      data-slot="stepper-item"
      data-state={state}
      className="group/step flex flex-1 items-center gap-2 last:flex-none group-data-[orientation=vertical]/stepper:flex-col group-data-[orientation=vertical]/stepper:items-start"
    >
      <button
        type="button"
        data-slot="stepper-step"
        data-state={state}
        aria-current={state === StepState.current ? ARIA_CURRENT_STEP : undefined}
        disabled={props.disabled === true}
        className={`flex min-w-0 items-center gap-2 rounded-md p-1 text-left outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 enabled:cursor-pointer enabled:hover:bg-accent/50 disabled:cursor-not-allowed disabled:opacity-50 ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
        onClick={() => pressStep(props)}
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
            {props.index}
          </span>
        </span>
        <span className="flex min-w-0 flex-col">
          <span
            data-slot="stepper-label"
            className="truncate text-sm font-medium text-muted-foreground group-data-[state=complete]/step:text-foreground group-data-[state=current]/step:text-foreground"
          >
            {props.label}
          </span>
          <span
            data-slot="stepper-description"
            className="truncate text-xs text-muted-foreground empty:hidden"
          >
            {props.description}
          </span>
        </span>
      </button>
      <span
        aria-hidden="true"
        data-slot="stepper-separator"
        className="h-px min-w-4 flex-1 bg-border group-last/step:hidden group-data-[state=complete]/step:bg-primary group-data-[orientation=vertical]/stepper:ml-4 group-data-[orientation=vertical]/stepper:h-6 group-data-[orientation=vertical]/stepper:w-px group-data-[orientation=vertical]/stepper:flex-none"
      />
    </li>
  )
}
