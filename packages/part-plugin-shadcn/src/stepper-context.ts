/**
 * State a `shadcn:stepper` shares with the steps and panels inside it. The platform wraps every
 * node in its own element, so steps and panels cannot find each other by DOM position; they read
 * the current step and the element ids from this context instead.
 */
import { createContext, useContext } from 'react'

/**
 * Position of a step relative to the current one, written to `data-state` for styling: `complete`
 * before the current step, `current` for it, `upcoming` after it.
 */
export const StepState = { complete: 'complete', current: 'current', upcoming: 'upcoming' } as const

export type StepState = keyof typeof StepState

/** What the stepper shares: current step, linear flag, id prefix and the select callback. */
export type IStepperContext = {
  /** Current step number, counted from 1. */
  readonly value: number
  /** True when steps after the current one cannot be opened from the list. */
  readonly linear: boolean
  /** Prefix of the step and panel element ids, unique per stepper. */
  readonly baseId: string
  /** Opens `step`; the stepper reports it as `change`. */
  readonly select: (step: number) => void
}

/** Context outside any stepper: step 1 is current, nothing can be selected. */
const DETACHED_STEPPER: IStepperContext = {
  value: 1,
  linear: true,
  baseId: 'stepper',
  select: () => undefined
}

/** React context carrying the nearest stepper's state. */
export const StepperContext = createContext<IStepperContext>(DETACHED_STEPPER)

/** Reads the nearest stepper's state. */
export function useStepper(): IStepperContext {
  return useContext(StepperContext)
}

/** State of `step` when `value` is the current step. */
export function stepStateOf(step: number, value: number): StepState {
  if (step < value) return StepState.complete
  return step === value ? StepState.current : StepState.upcoming
}

/**
 * True when `step` cannot be opened: disabled by metadata, or ahead of the current step in a linear
 * flow.
 */
export function stepLocked(step: number, disabled: boolean, stepper: IStepperContext): boolean {
  return disabled || (stepper.linear && step > stepper.value)
}

/** Element id of the button of `step`. */
export function stepButtonId(baseId: string, step: number): string {
  return `${baseId}-step-${step}`
}

/** Element id of the panel of `step`. */
export function stepPanelId(baseId: string, step: number): string {
  return `${baseId}-panel-${step}`
}
