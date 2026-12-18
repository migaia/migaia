/**
 * Shadcn stepper panel part (`shadcn:stepper-panel`): the content of one step of the enclosing
 * `shadcn:stepper`. Every panel stays mounted and only the current step's panel is shown, so form
 * fields of steps the user left keep their values; the panel is labelled by its step button.
 */
import type { CSSProperties, ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { stepButtonId, stepPanelId, useStepper } from '../../stepper-context.ts'

/** Props accepted by `ShadcnStepperPanel`. */
type IShadcnStepperPanelProps = {
  readonly step?: number
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

/** Panel visibility written to `data-state`: `active` on its step, `inactive` otherwise. */
const PanelState = { active: 'active', inactive: 'inactive' } as const

/** Style of a panel that is not the current step; overrides any display its class sets. */
const HIDDEN_PANEL_STYLE: CSSProperties = { display: 'none' }

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:wizard'],
  component: 'ShadcnStepperPanel',
  container: true,
  props: { step: 'number', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:stepper', props: { value: 1 } }] },
    category: 'navigation',
    title: { zh: '步骤面板', en: 'Stepper panel' },
    label: 'Stepper panel',
    description: {
      zh: '某一步的内容；始终挂载，只在当前步骤显示，表单值不会丢失',
      en: 'Content of one step; stays mounted and shows only on its step, so form values are kept.'
    },
    examples: [{ step: 1, className: 'grid gap-4', testId: 'shadcn-stepper-panel' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Panel of one step: shown on its step, hidden but mounted otherwise. */
export function ShadcnStepperPanel(props: IShadcnStepperPanelProps) {
  /** Enclosing stepper. */
  const stepper = useStepper()
  /** Step this panel belongs to. */
  const step = props.step ?? 1
  /** True while this panel's step is current. */
  const active = step === stepper.value
  return (
    <div
      role="group"
      id={stepPanelId(stepper.baseId, step)}
      aria-labelledby={stepButtonId(stepper.baseId, step)}
      data-slot="stepper-panel"
      data-state={active ? PanelState.active : PanelState.inactive}
      hidden={!active}
      className={props.className}
      style={active ? props.style : { ...props.style, ...HIDDEN_PANEL_STYLE }}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
