/** Localized names of named slots, as the outline shows them. */
import type { studioMessages } from './messages.ts'

/** Message key of the localized name of each well-known slot; other slots show their own name. */
const SLOT_LABEL_KEYS = {
  default: 'slotDefault',
  header: 'slotHeader',
  footer: 'slotFooter',
  trigger: 'slotTrigger',
  content: 'slotContent'
} as const

/** Localized name of slot `name`; an unknown slot keeps its own name. */
export function slotName(
  name: string,
  catalog: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  return Object.hasOwn(SLOT_LABEL_KEYS, name)
    ? catalog[SLOT_LABEL_KEYS[name as keyof typeof SLOT_LABEL_KEYS]]
    : name
}
