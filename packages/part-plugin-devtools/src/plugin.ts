/**
 * Dev-only Partom Devtools plugin entry (`plugins/devtools/plugin.ts`, `parts R6`). Contributes
 * `DevtoolsProvider` as a dev-only root `<App />` wrapper (`devOnly: true`) so production builds
 * omit the import and never bundle devtools code into `dist/`.
 */
import type { IAppRootWrapper, IPartPlugin } from '@migaia/part-host'
import type { IProject } from '@migaia/part-host'

/** Optional configuration accepted under `part.config.ts` `pluginOptions.devtools`. */
export type IDevtoolsPluginOptions = {
  /** Explicitly disable devtools even in dev mode when `false`. */
  readonly enabled?: boolean
  /** Open the devtools floating drawer automatically on mount when `true`. */
  readonly defaultOpen?: boolean
}

/** Root wrapper descriptor tagged with `devOnly: true` so production builds strip it completely. */
export type IDevtoolsAppRootWrapper = IAppRootWrapper & {
  /** Signals codegen to emit this wrapper only when `options.dev === true`. */
  readonly devOnly: true
}

/** Optional codegen mode context accepted by `getDevtoolsRootWrappers`. */
export type IDevtoolsWrapperContext = {
  /** True for dev builds, false for production builds. */
  readonly dev?: boolean
}

/** Absolute path to the dev-only `DevtoolsProvider` component module. */
const DEVTOOLS_PANEL_FILE = '@migaia/part-plugin-devtools'

/** Reads optional `pluginOptions.devtools` from `project.config`. */
function readDevtoolsOptions(project: IProject): IDevtoolsPluginOptions {
  /** Raw devtools option bag configured in `part.config.ts`, if any. */
  const raw = project.config.pluginOptions?.devtools
  return (raw ?? {}) as IDevtoolsPluginOptions
}

/** Returns the dev-only `DevtoolsProvider` root wrapper; returns `[]` in production builds. */
function getDevtoolsRootWrappers(
  project: IProject,
  context?: IDevtoolsWrapperContext
): readonly IDevtoolsAppRootWrapper[] {
  if (context?.dev === false) return []
  if (process.env.NODE_ENV === 'production') return []
  /** Configured devtools plugin options. */
  const opts = readDevtoolsOptions(project)
  if (opts.enabled === false) return []
  /** Canonical `<org>/<project>` slug forwarded for Studio jump-to-metadata URLs. */
  const projectSlug = `${project.info.org}/${project.info.project}`
  /** Static JSX prop string passed to `DevtoolsProvider`. */
  const propsParts = [`project={${JSON.stringify(projectSlug)}}`]
  if (opts.defaultOpen === true) propsParts.push('defaultOpen={true}')
  return [
    {
      modulePath: DEVTOOLS_PANEL_FILE,
      component: 'DevtoolsProvider',
      propsExpr: propsParts.join(' '),
      order: 90,
      devOnly: true
    }
  ]
}

/** Devtools plugin definition loaded dynamically by `scanProject`. */
const devtoolsPlugin: IPartPlugin = {
  name: 'devtools',
  getAppRootWrappers: getDevtoolsRootWrappers
}

export default devtoolsPlugin
