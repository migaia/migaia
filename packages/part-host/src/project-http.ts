/**
 * Request controller of a scanned project as the dev state reports it, so the editor can show the
 * `http` Feature in use and offer the implementations the project can switch to.
 */
import type { IProject } from './scan.ts'

/** Request controller in use and the controllers a project can switch to. */
export type IProjectHttpState = {
  /** Controller named by `http` in the project config; absent when the config names none. */
  readonly http?: string
  /** Built-in controllers (`fetch`, `xhr`) then those the project's plugins register. */
  readonly httpFeatures: readonly string[]
}

/** Request controller of `project` and the controllers it can switch to. */
export function projectHttpState(project: IProject): IProjectHttpState {
  /** Registered controller names. */
  const httpFeatures = [...project.pluginRegistry.httpFeatures.keys()]
  return project.config.http === undefined
    ? { httpFeatures }
    : { http: project.config.http, httpFeatures }
}
