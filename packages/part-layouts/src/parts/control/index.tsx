/**
 * Layout control part (`layout:control`): one button that runs one action of the owning
 * `LayoutController`, so a toolbar or a region header is plain metadata around it. The label comes
 * from metadata; `aria-pressed` carries the collapse or drawer state.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  LayoutRegionId,
  useLayoutSnapshot,
  useOptionalLayoutController,
  type ILayoutSnapshot,
  type LayoutController
} from '../../runtime.ts'

/**
 * Controller actions a control runs: `collapse` toggles the collapse of `regionId`, `drawer`
 * toggles the drawer overlay, `focus` moves layout focus to the next region (as `F6` does).
 */
export const LayoutControlAction = {
  collapse: 'collapse',
  drawer: 'drawer',
  focus: 'focus'
} as const

export type LayoutControlAction = keyof typeof LayoutControlAction

/** Props accepted by `LayoutControl`. */
export type ILayoutControlProps = {
  readonly action?: LayoutControlAction
  readonly regionId?: string
  readonly label?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  examples: [
    {
      action: 'collapse',
      regionId: 'sidebar',
      label: { zh: '侧栏', en: 'Sidebar' },
      className: 'px-2 py-1',
      testId: 'layout-collapse-sidebar'
    }
  ],
  escape: { reason: 'one button bound to the owning layout controller', kind: 'primitive' },
  library: 'layout',
  component: 'LayoutControl',
  editor: {
    title: { zh: '布局控制', en: 'Layout control' },
    description: {
      zh: '收起区域、开关抽屉或切换焦点区域的按钮',
      en: 'Button that collapses a region, toggles the drawer or moves region focus'
    },
    category: { zh: '布局', en: 'Layout' },
    preview: { placeholder: true }
  },
  props: {
    action: { type: 'string', options: ['collapse', 'drawer', 'focus'] },
    regionId: { type: 'string', options: ['header', 'sidebar', 'main', 'aside', 'footer'] },
    label: 'string',
    className: 'string',
    testId: 'string'
  },
  events: []
})

/** Runs `action` on `controller`; `regionId` names the region a collapse toggles. */
function runControlAction(
  controller: LayoutController,
  action: LayoutControlAction,
  regionId: string
): void {
  if (action === LayoutControlAction.collapse) controller.toggleCollapsed(regionId)
  else if (action === LayoutControlAction.drawer) controller.toggleDrawer()
  else controller.cycleRegionFocus()
}

/** The on/off state `action` toggles, or `undefined` for an action without one (focus). */
function controlPressed(
  snapshot: ILayoutSnapshot | undefined,
  action: LayoutControlAction,
  regionId: string
): boolean | undefined {
  if (snapshot === undefined || action === LayoutControlAction.focus) return undefined
  if (action === LayoutControlAction.drawer) return snapshot.drawerOpen
  return snapshot.collapsed[regionId] === true
}

/** Button running one layout controller action; does nothing outside a layout controller. */
export function LayoutControl(props: ILayoutControlProps) {
  /** Owning layout controller when mounted inside `layout:shell-grid`. */
  const controller = useOptionalLayoutController()
  /** Live layout snapshot for the pressed state. */
  const snapshot = useLayoutSnapshot(controller)
  /** Action this control runs. */
  const action = props.action ?? LayoutControlAction.collapse
  /** Region a collapse action toggles. */
  const regionId = props.regionId ?? LayoutRegionId.sidebar

  return (
    <button
      type="button"
      {...(props.attrs as object)}
      data-testid={props.testId}
      data-layout-action={action}
      aria-pressed={controlPressed(snapshot, action, regionId)}
      onClick={() => {
        if (controller !== undefined) runControlAction(controller, action, regionId)
      }}
      className={props.className}
    >
      {props.label}
    </button>
  )
}
