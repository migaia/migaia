/** Single event-chain modifier chip (`debounce`, `throttle`, or `once`). */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { normalizeUiLocale } from '@migaia/part-host'
import { removeChainModifier, updateChainModifierMs } from '../../runtime-entry.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { IChain, IModifier, INodePatch } from '../../studio-helpers/types.ts'

/** Props accepted by `ModifierChip`. */
type IModifierChipProps = {
  readonly event: string
  readonly chain: IChain
  readonly mod: IModifier
  readonly index: number
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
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

/** Resolves a modifier kind token (`debounce` | `throttle` | `once`) to its catalog label. */
function localizeModifierName(
  use: IModifier['use'],
  catalog: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  if (use === 'debounce') return catalog.modifierDebounce
  if (use === 'throttle') return catalog.modifierThrottle
  if (use === 'once') return catalog.modifierOnce
  return use
}

/** Renders one editable event modifier chip with optional delay input and remove button. */
export function ModifierChip(props: IModifierChipProps) {
  const { event, chain, mod, index, onPatch } = props
  /** Active message catalog for modifier labels and accessible input names. */
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  const readOnly = Boolean(props.readOnly)
  return (
    <div className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px]">
      <span>{localizeModifierName(mod.use, catalog)}</span>
      {mod.use === 'debounce' || mod.use === 'throttle' ? (
        <Input
          type="number"
          aria-label={catalog.modifierDelayAria}
          disabled={readOnly}
          readOnly={readOnly}
          value={mod.ms ?? 300}
          onChange={(e) =>
            !readOnly &&
            emitModifierPatch(
              event,
              updateChainModifierMs(chain, index, Number(e.target.value) || 0),
              onPatch
            )
          }
          className="h-5 w-14 px-1 font-mono text-[10px]"
        />
      ) : null}
      <Button
        variant="ghost"
        size="xs"
        disabled={readOnly}
        onClick={() =>
          !readOnly && emitModifierPatch(event, removeChainModifier(chain, index), onPatch)
        }
        className="h-5 px-1 text-muted-foreground hover:text-foreground"
      >
        ×
      </Button>
    </div>
  )
}
