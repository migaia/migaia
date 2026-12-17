import { defineEffect } from '@migaia/part-host'
import { deriveSlugFromTitle } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: Readonly<Record<string, never>>
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Project identifier suggested for a typed project name: its slug, or empty for a blank name. The
 * wizard writes it into the identifier field until the user edits that field.
 */
export async function runProjTitleChange(ctx: ICtx): Promise<string> {
  /** Typed project name. */
  const title = String(ctx.detail?.value ?? '').trim()
  return title === '' ? '' : deriveSlugFromTitle(title, 'proj')
}

export default defineEffect({ run: 'runProjTitleChange', reads: [], writes: [] })
