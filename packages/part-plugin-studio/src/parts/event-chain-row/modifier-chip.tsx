/** Single event-chain modifier chip (`debounce`, `throttle`, or `once`). */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { removeChainModifier, updateChainModifierMs } from '../../runtime-entry.ts'
import type { IChain, IModifier, INodePatch } from '../../studio-helpers/types.ts'

/** Props accepted by `ModifierChip`. */
type IModifierChipProps = {
  readonly event: string
  readonly chain: IChain
  readonly mod: IModifier
  readonly index: number
  readonly onPatch?: (patch: INodePatch) => void
}

/** Emits an updated event chain patch for `event`. */
function emitModifierPatch(
  event: string,
  chain: IChain | undefined,
  onPatch?: (patch: INodePatch) => void
): void {
  onPatch?.({ op: 'event-chain', event, chain, immediate: true })
}

/** Renders one editable event modifier chip with optional delay input and remove button. */
export function ModifierChip(props: IModifierChipProps) {
  const { event, chain, mod, index, onPatch } = props
  return (
    <div className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
      <span>{mod.use}</span>
      {mod.use === 'debounce' || mod.use === 'throttle' ? (
        <Input
          type="number"
          value={mod.ms ?? 300}
          onChange={(e) =>
            emitModifierPatch(
              event,
              updateChainModifierMs(chain, index, Number(e.target.value) || 0),
              onPatch
            )
          }
          className="h-5 w-14 px-1 text-[10px]"
        />
      ) : null}
      <Button
        variant="ghost"
        size="xs"
        onClick={() => emitModifierPatch(event, removeChainModifier(chain, index), onPatch)}
        className="h-5 px-1 text-muted-foreground hover:text-foreground"
      >
        ×
      </Button>
    </div>
  )
}
