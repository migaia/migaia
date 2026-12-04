/** Bounded most-recent-first id lists kept by the palette store. */
import { defineHelper } from '@migaia/part-host'

/** Most starred parts the palette keeps. */
export const PALETTE_FAVOURITES_LIMIT = 24

/** Most recently dragged parts the palette keeps. */
export const PALETTE_RECENT_LIMIT = 12

/** `ids` with `id` moved to the front, cut to `limit` entries. */
export function withFront(ids: readonly string[], id: string, limit: number): string[] {
  /** `id` first, then every other id in its order. */
  const next = [id]
  for (const other of ids) {
    if (next.length >= limit) break
    if (other !== id) next.push(other)
  }
  return next
}

/** `ids` without `id`. */
export function without(ids: readonly string[], id: string): string[] {
  return ids.filter((other) => other !== id)
}

export default defineHelper({})
