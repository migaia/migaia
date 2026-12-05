/**
 * Router settings of a scanned project as the dev state reports them, so the editor can show the
 * active router engine and offer the engines the project's plugins register.
 */
import type { IProject } from './scan.ts'

/** Router engine in use and the engines a project can switch to. */
export type IProjectRouterState = {
  /** Engine named by `router` in the project config; absent when the config names none. */
  readonly router?: string
  /** Engines registered by the project's plugins, in registration order. */
  readonly routers: readonly string[]
}

/** Router engine of `project` and the engines its plugins register. */
export function projectRouterState(project: IProject): IProjectRouterState {
  /** Registered engine names. */
  const routers = [...project.pluginRegistry.routerEmitters.keys()]
  return project.config.router === undefined
    ? { routers }
    : { router: project.config.router, routers }
}
