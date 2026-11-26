/**
 * Studio event-chain editor component (`form/event-chain-editor.tsx`): Displays event modifiers,
 * ordered steps with drag-reorder metadata, step `when` conditions, and "Open Source" links.
 */
import type { ReactElement } from 'react'
import type { IEventChain, IStep } from '@migaia/part-host'
import type { IEffectSourceLocation } from './events.ts'

/** Props accepted by `StudioEventChainEditor`. */
export type IStudioEventChainEditorProps = {
  readonly eventName: string
  readonly chain: IEventChain
  readonly sourceLocations?: Readonly<Record<string, IEffectSourceLocation>>
}

/** Summarizes a single `IStep` into a stable label and optional effect id. */
function describeStep(step: IStep): { readonly label: string; readonly effectId?: string } {
  if ('effect' in step) return { label: `effect:${step.effect}`, effectId: step.effect }
  if ('set' in step) return { label: `set:${step.set.store}.${step.set.select}` }
  if ('resource' in step) return { label: `resource:${step.resource}` }
  if ('dialog' in step) return { label: `dialog:${step.dialog}` }
  if ('navigate' in step) return { label: 'navigate' }
  return { label: 'step' }
}

/** Renders the event-chain editor displaying modifiers, ordered steps, and Open Source targets. */
export function StudioEventChainEditor(props: IStudioEventChainEditorProps): ReactElement {
  /** Lookup map from effect id to source file + 1-based line number. */
  const locations = props.sourceLocations ?? {}
  /** Event modifiers attached to the chain. */
  const modifiers = props.chain.modifiers ?? []

  return (
    <section data-event-chain={props.eventName}>
      <div data-event-modifiers={props.eventName}>
        {modifiers.map((mod, idx) => (
          <span key={`${mod.use}-${idx}`} data-modifier={mod.use} data-modifier-ms={mod.ms}>
            {mod.ms !== undefined ? `${mod.use} ${mod.ms}ms` : mod.use}
          </span>
        ))}
      </div>
      <ol data-event-steps={props.eventName}>
        {props.chain.steps.map((step, index) => {
          const info = describeStep(step)
          const loc = info.effectId !== undefined ? locations[info.effectId] : undefined
          return (
            <li
              key={`${info.label}-${index}`}
              data-step-index={index}
              data-step-label={info.label}
              data-has-when={step.when !== undefined ? 'true' : 'false'}
            >
              <span>{info.label}</span>
              {loc !== undefined ? (
                <a
                  data-open-source={loc.effectId}
                  data-source-file={loc.file}
                  data-source-line={loc.line}
                  href={`file://${loc.file}#L${loc.line}`}
                >
                  Open Source
                </a>
              ) : null}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
