/**
 * Text of a write the host refused: what failed, in the editor's language, then the host's reason.
 * The reason stays the host's own text because it names exact fields, ids and files.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** `label`, then `reason` after the locale's separator; `label` alone when the host gave none. */
export function refusedText(catalog: ICatalog, label: string, reason: string | undefined): string {
  return reason ? `${label}${catalog.reasonSep}${reason}` : label
}

export default defineHelper({})
