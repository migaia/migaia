/**
 * Single inspector event chain row (`studio:event-chain-row`, `data-testid="chain-<event>"`):
 * edits modifiers (`ModifierChip`) and ordered steps (`StudioEventStepRow`).
 */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, type IRootProps } from '@migaia/part-host'
import { addChainModifier, appendChainStep } from '../../helpers/draft-ops.ts'
import type { IChain, IEventChainRow, INodePatch, IUnit } from '../../types.ts'
import { StudioEventStepRow } from '../event-step-row/index.tsx'
import { ModifierChip } from './modifier-chip.tsx'

/** Props accepted by `StudioEventChainRow`. */
type IEventChainRowProps = {
  readonly item?: IEventChainRow
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

/** Emits an updated event chain patch for `event`. */
function emitChain(event: string, chain: IChain | undefined, onPatch?: (patch: INodePatch) => void): void {
  onPatch?.({ op: 'event-chain', event, chain, immediate: true })
}

/** Builds flat `store.field` select options across all project stores in O(S*F). */
function storeFieldOptions(stores: readonly IUnit[], shapes: Readonly<Record<string, readonly string[]>>): string[] {
  const out: string[] = []
  for (const st of stores) {
    for (const field of shapes[st.id] ?? []) out.push(`${st.id}.${field}`)
  }
  return out
}

export default definePart({
  library: 'studio',
  component: 'StudioEventChainRow',
  props: { item: 'object' },
  events: ['patch']
})

/** Fine-grained event chain editor card preserving `data-testid="chain-<event>"`. */
export function StudioEventChainRow(props: IEventChainRowProps) {
  const item = props.item
  if (!item) return null
  const chain: IChain = item.chain ?? { steps: [] }
  const modifiers = chain.modifiers ?? []
  const fieldOptions = storeFieldOptions(item.stores, item.storeShapes)
  const firstEffect = item.effects[0]?.id
  const firstField = fieldOptions[0]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid={`chain-${item.event}`} className="flex flex-col gap-1.5 rounded-md border border-border bg-card p-2 text-xs">
      <div className="flex items-center justify-between gap-1">
        <span className="font-mono font-medium">on:{item.event}</span>
        <div className="flex gap-1">
          <Button variant="outline" size="xs" disabled={!firstEffect} onClick={() => firstEffect && emitChain(item.event, appendChainStep(chain, { effect: firstEffect }), props.onPatch)}>+ Effect</Button>
          <Button
            variant="outline"
            size="xs"
            disabled={!firstField}
            onClick={() => {
              if (!firstField) return
              const [store, select] = firstField.split('.')
              emitChain(item.event, appendChainStep(chain, { set: { store, select }, value: { $event: true } }), props.onPatch)
            }}
          >+ Set</Button>
        </div>
      </div>
      {modifiers.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          {modifiers.map((m, i) => <ModifierChip key={`m-${i}`} event={item.event} chain={chain} mod={m} index={i} onPatch={props.onPatch} />)}
        </div>
      ) : null}
      {chain.steps.length > 0 ? (
        <Select onValueChange={(v) => emitChain(item.event, addChainModifier(chain, v as 'debounce' | 'throttle' | 'once'), props.onPatch)}>
          <SelectTrigger size="sm" className="h-6 w-32 text-[10px]"><SelectValue placeholder="+ modifier" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="debounce" className="text-xs">debounce</SelectItem>
            <SelectItem value="throttle" className="text-xs">throttle</SelectItem>
            <SelectItem value="once" className="text-xs">once</SelectItem>
          </SelectContent>
        </Select>
      ) : null}
      {chain.steps.map((step, i) => (
        <StudioEventStepRow key={`s-${i}`} event={item.event} chain={chain} step={step} index={i} effects={item.effects} fieldOptions={fieldOptions} onPatch={props.onPatch} />
      ))}
    </div>
  )
}
