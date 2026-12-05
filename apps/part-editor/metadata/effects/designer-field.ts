/**
 * Keeps the text typed into a layout designer field until the field commits it on blur or Enter, so
 * the controlled input shows each keystroke. A commit drops the text (`text` not a string), and the
 * field shows the stored value again.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

export default defineEffect({
  run: 'designerField',
  writes: ['designer'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Typed texts with field `key` set to `text`, or without it when `text` is not a string. */
function fieldsWith(
  fields: Readonly<Record<string, string>>,
  key: string,
  text: unknown
): Record<string, string> {
  const { [key]: _previous, ...rest } = fields
  return typeof text === 'string' ? { ...rest, [key]: text } : rest
}

/** Effect entry point: stores or drops the typed text of field `detail.key`. */
export function designerField(ctx: IProjectEffectContext<'designer-field'>): void {
  /** Field and its typed text. */
  const detail = ctx.detail as { readonly key?: string; readonly text?: unknown } | undefined
  /** Field key. */
  const key = detail?.key ?? ''
  if (key === '') return
  ctx.stores.designer.update((s) => ({
    ...s,
    fields: fieldsWith(s.fields as Readonly<Record<string, string>>, key, detail?.text)
  }))
}
