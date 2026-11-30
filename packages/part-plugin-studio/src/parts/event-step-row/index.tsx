/**
 * Single event-chain step row (`studio:event-step-row`): edits one `effect`, `set`, or `locale`
 * step inside an event chain.
 */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, type IRootProps } from '@migaia/part-host'
import { removeChainStep, replaceChainStep } from '../../runtime-entry.ts'
import { isEventRef } from '../../studio-helpers/tree.ts'
import type { IChain, INodePatch, IStep, IUnit } from '../../studio-helpers/types.ts'

/** Props accepted by `StudioEventStepRow`. */
type IEventStepRowProps = {
  readonly event?: string
  readonly chain?: IChain
  readonly step?: IStep
  readonly index?: number
  readonly effects?: readonly IUnit[]
  readonly fieldOptions?: readonly string[]
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

/** Emits an updated event chain patch for `event`. */
function commitStep(
  event: string,
  chain: IChain | undefined,
  onPatch?: (patch: INodePatch) => void
): void {
  onPatch?.({ op: 'event-chain', event, chain, immediate: true })
}

export default definePart({
  examples: [{ title: 'event-step-row' }],
  library: 'studio',
  component: 'StudioEventStepRow',
  props: {
    event: 'string',
    chain: 'object',
    step: 'object',
    index: 'number',
    effects: 'array',
    fieldOptions: 'array'
  },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Fine-grained editor row for one step of an event chain. */
export function StudioEventStepRow(props: IEventStepRowProps) {
  const { event, chain, step, onPatch } = props
  const index = props.index ?? 0
  const effects = props.effects ?? []
  const fieldOptions = props.fieldOptions ?? []
  if (!event || !chain || !step) return null

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex items-center gap-1 rounded bg-muted/50 p-1"
    >
      {'effect' in step ? (
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <Select
            value={step.effect}
            onValueChange={(eff) =>
              commitStep(event, replaceChainStep(chain, index, { ...step, effect: eff }), onPatch)
            }
          >
            <SelectTrigger size="sm" className="h-6 min-w-0 flex-1 font-mono text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {effects.map((ef) => (
                <SelectItem key={ef.id} value={ef.id} className="font-mono text-xs">
                  effect:{ef.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            aria-label="Effect args JSON"
            placeholder="args JSON"
            defaultValue={
              (step as { readonly args?: unknown }).args
                ? JSON.stringify((step as { readonly args?: unknown }).args)
                : ''
            }
            onBlur={(e) => {
              const raw = e.target.value.trim()
              if (raw === '') {
                commitStep(event, replaceChainStep(chain, index, { effect: step.effect }), onPatch)
                return
              }
              try {
                const parsed = JSON.parse(raw) as Record<string, unknown>
                commitStep(
                  event,
                  replaceChainStep(chain, index, {
                    effect: step.effect,
                    args: parsed
                  } as unknown as IStep),
                  onPatch
                )
              } catch {
                /* ignore invalid JSON until complete */
              }
            }}
            className="h-6 w-20 font-mono text-[10px]"
          />
        </div>
      ) : 'navigate' in (step as Record<string, unknown>) ? (
        <Input
          placeholder="/path"
          value={String((step as unknown as { readonly navigate?: string }).navigate ?? '')}
          onChange={(e) =>
            commitStep(
              event,
              replaceChainStep(chain, index, { navigate: e.target.value } as unknown as IStep),
              onPatch
            )
          }
          className="h-6 min-w-0 flex-1 font-mono text-[10px]"
        />
      ) : 'set' in step ? (
        <div className="flex flex-1 items-center gap-1">
          <Select
            value={`${step.set.store}.${step.set.select}`}
            onValueChange={(target) => {
              const [store, select] = target.split('.')
              commitStep(
                event,
                replaceChainStep(chain, index, { ...step, set: { store, select } }),
                onPatch
              )
            }}
          >
            <SelectTrigger size="sm" className="h-6 flex-1 font-mono text-[10px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {fieldOptions.map((key) => (
                <SelectItem key={key} value={key} className="font-mono text-xs">
                  {key}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={isEventRef(step.value) ? '$event' : String(step.value ?? '')}
            onChange={(e) => {
              const val = e.target.value === '$event' ? { $event: true } : e.target.value
              commitStep(event, replaceChainStep(chain, index, { ...step, value: val }), onPatch)
            }}
            className="h-6 w-20 font-mono text-[10px]"
          />
        </div>
      ) : (
        <span className="flex-1 font-mono text-[10px] text-muted-foreground">locale step</span>
      )}
      <Button
        variant="ghost"
        size="xs"
        onClick={() => commitStep(event, removeChainStep(chain, index), onPatch)}
      >
        ×
      </Button>
    </div>
  )
}
