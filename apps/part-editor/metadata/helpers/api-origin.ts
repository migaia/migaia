/** Shared browser-direct Local-mode origin resolver for `/__part/*` CORS requests. */
import { defineHelper } from '@migaia/part-host'

/** Holds the active `/__part/*` origin (empty in Cloud mode, `<localDevOrigin>` in Local mode). */
class PartApiOriginHolder {
  /** Normalized origin prefix without trailing slash, or empty string for same-origin Cloud mode. */
  #origin = ''

  /** Updates the active origin prefix for browser-direct Local mode or resets to same-origin. */
  set(origin: string | null | undefined): void {
    this.#origin =
      typeof origin === 'string' && origin.trim().length > 0
        ? origin.trim().replace(/\/+$/, '')
        : ''
  }

  /** Resolves a root-relative path against the active origin (passes absolute URLs through). */
  url(path: string): string {
    return path.startsWith('/') ? `${this.#origin}${path}` : path
  }
}

/** Shared origin holder for browser-direct Local-mode `/__part/*` CORS requests. */
const apiOrigin = new PartApiOriginHolder()

/** Configures the browser-direct Local dev server origin (or clears it for Cloud mode). */
export function setPartApiOrigin(origin: string | null | undefined): void {
  apiOrigin.set(origin)
}

/** Resolves a `/__part/...` path to either same-origin or `<localDevOrigin>/__part/...`. */
export function partApiUrl(path: string): string {
  return apiOrigin.url(path)
}

export default defineHelper({})
