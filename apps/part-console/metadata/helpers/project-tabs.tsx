/**
 * Shared project-scoped horizontal tab strip (`ConsoleProjectTabs`) used across every project
 * screen (`map`, `materials`, `data`, `history`, `builds`, `assets`) so project pages live in
 * project tabs rather than the tenant rail.
 */
import type { ReactElement } from 'react'
import { defineHelper } from '@migaia/part-host'
import { navigateTo } from './preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Active project tab identifier. */
export type IConsoleProjectTabId = 'map' | 'materials' | 'data' | 'history' | 'builds' | 'assets'

/** Props accepted by `ConsoleProjectTabs`. */
export type IConsoleProjectTabsProps = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly locale: string
  readonly activeTab: IConsoleProjectTabId
}

/** Normative horizontal project tab bar with SPA navigation and `role="tablist"`. */
export function ConsoleProjectTabs(props: IConsoleProjectTabsProps): ReactElement | null {
  if (props.tenant === '' || props.workspace === '' || props.project === '') return null
  /** Encoded project route prefix. */
  const pPrefix = `/t/${encodeURIComponent(props.tenant)}/w/${encodeURIComponent(props.workspace)}/p/${encodeURIComponent(props.project)}`
  /** Ordered project-scoped tabs. */
  const tabs: readonly { readonly id: IConsoleProjectTabId; readonly label: string; readonly path: string }[] =
    [
      { id: 'map', label: tConsole(props.locale, 'project.tabMap'), path: pPrefix },
      {
        id: 'materials',
        label: tConsole(props.locale, 'project.tabMaterials'),
        path: `${pPrefix}/materials`
      },
      { id: 'data', label: tConsole(props.locale, 'project.tabData'), path: `${pPrefix}/data` },
      {
        id: 'history',
        label: tConsole(props.locale, 'project.tabHistory'),
        path: `${pPrefix}/history`
      },
      {
        id: 'builds',
        label: tConsole(props.locale, 'project.tabBuilds'),
        path: `${pPrefix}/builds`
      },
      {
        id: 'assets',
        label: tConsole(props.locale, 'project.tabAssets'),
        path: `${pPrefix}/assets`
      }
    ]

  return (
    <div className="ts-tabs" role="tablist" data-testid="project-tabs">
      {tabs.map((tab) => {
        /** Whether this tab matches the current project route. */
        const active = tab.id === props.activeTab
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={active ? 'ts-tab ts-tab-on' : 'ts-tab'}
            style={{ background: 'transparent', border: 0 }}
            onClick={() => navigateTo(tab.path)}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

export default defineHelper({})
