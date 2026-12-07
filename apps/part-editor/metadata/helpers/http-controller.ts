/**
 * Request controllers the top bar's switch knows by name: the framework's built-in `http` Features.
 * Another controller a plugin registers shows its registered name.
 */
import { defineHelper } from '@migaia/part-host'
import { studioMessages } from '../messages/studio.ts'

/** Localized studio messages of one locale. */
type IStudioCatalog = (typeof studioMessages)[keyof typeof studioMessages]

/**
 * Built-in controller names as `pluginRegistry.httpFeatures` registers them. `fetch` is also the
 * controller a project uses when its config names none (the emitted wiring skips `fetch`).
 */
export const HttpController = {
  fetch: 'fetch',
  xhr: 'xhr'
} as const

/** Display name of a request controller; an unknown one shows its registered name. */
export function httpLabel(name: string, catalog: IStudioCatalog): string {
  if (name === HttpController.fetch) return catalog.httpFetch
  if (name === HttpController.xhr) return catalog.httpXhr
  return name
}

export default defineHelper({})
