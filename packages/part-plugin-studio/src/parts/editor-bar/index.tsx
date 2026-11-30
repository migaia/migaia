/**
 * Normative 48px 天枢 editor top bar (`studio:editor-bar`): crumbs, pages menu, mode, snap,
 * undo/redo, device width switcher, sync dot, preview, one primary Publish, and avatar menu holding
 * theme & language preferences. Every button carries a 300ms shadcn Tooltip.
 */
import { useState, type ReactNode } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { TianshuSegmentedControl } from '@migaia/part-plugin-shadcn/tianshu'
import { definePart, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'
import type { ISelectOption } from '../../studio-helpers/types.ts'
import { EditorBarCrumbs } from './bar-crumbs.tsx'

/** Supported canvas device frame widths (`desktop` = 1280, `tablet` = 768, `mobile` = 390). */
export type IStudioDeviceWidth = 'desktop' | 'tablet' | 'mobile'

/** Structured diagnostic item displayed inside the Editor problems popover. */
export type IStudioProblemItem = {
  readonly code?: string
  readonly message: string
  readonly nodeAddress?: string
}

/** Props accepted by `StudioEditorBar`. */
type IEditorBarProps = {
  readonly children?: ReactNode
  readonly projectId?: string
  readonly projectTitle?: string
  readonly pageId?: string
  readonly pageTitle?: string
  readonly pageOptions?: readonly ISelectOption[]
  readonly readOnly?: boolean
  readonly projectOptions?: readonly ISelectOption[]
  readonly selectMode?: boolean
  readonly showGrid?: boolean
  readonly deviceWidth?: IStudioDeviceWidth
  readonly undoDisabled?: boolean
  readonly redoDisabled?: boolean
  readonly openUrl?: string
  readonly themeMode?: string
  readonly themeOptions?: readonly ISelectOption[]
  readonly locale?: 'en' | 'zh'
  readonly statusPhase?: string
  readonly statusDetail?: string
  readonly lastWriteMs?: number
  readonly paintMs?: number
  readonly errorText?: string
  readonly problems?: readonly IStudioProblemItem[]
  readonly userName?: string
  readonly userEmail?: string
  readonly onSwitchTarget?: (projectId: string) => void
  readonly onSwitchPage?: (pageId: string) => void
  readonly onAddPage?: () => void
  readonly onSelectModeChange?: (on: boolean) => void
  readonly onShowGridChange?: (on: boolean) => void
  readonly onDeviceWidthChange?: (width: IStudioDeviceWidth) => void
  readonly onUndo?: () => void
  readonly onRedo?: () => void
  readonly onReload?: () => void
  readonly onPublish?: () => void
  readonly onThemeChange?: (mode: string) => void
  readonly onLocaleChange?: (locale: string) => void
  readonly onSelectProblem?: (detail: { readonly id: string; readonly scroll: boolean }) => void
  readonly onSignOut?: () => void
} & IRootProps

export default definePart({
  examples: [{ projectTitle: 'Orders Admin', pageId: 'home', selectMode: true, showGrid: true }],
  library: 'studio',
  component: 'StudioEditorBar',
  container: true,
  props: {
    projectId: 'string',
    projectTitle: 'string',
    pageId: 'string',
    pageTitle: 'string',
    pageOptions: 'array',
    readOnly: 'boolean',
    projectOptions: 'array',
    selectMode: 'boolean',
    showGrid: 'boolean',
    deviceWidth: 'string',
    undoDisabled: 'boolean',
    redoDisabled: 'boolean',
    openUrl: 'string',
    themeMode: 'string',
    themeOptions: 'array',
    locale: 'string',
    statusPhase: 'string',
    statusDetail: 'string',
    lastWriteMs: 'number',
    paintMs: 'number',
    errorText: 'string',
    problems: 'array',
    userName: 'string',
    userEmail: 'string'
  },
  events: [
    'switchTarget',
    'switchPage',
    'addPage',
    'selectModeChange',
    'showGridChange',
    'deviceWidthChange',
    'undo',
    'redo',
    'reload',
    'publish',
    'themeChange',
    'localeChange',
    'selectProblem',
    'signOut'
  ],
  eventPayloads: {
    switchTarget: 'studio-action',
    switchPage: 'studio-action',
    addPage: 'studio-action',
    selectModeChange: 'studio-action',
    showGridChange: 'studio-action',
    deviceWidthChange: 'studio-action',
    undo: 'studio-action',
    redo: 'studio-action',
    reload: 'studio-action',
    publish: 'studio-action',
    themeChange: 'studio-action',
    localeChange: 'studio-action',
    selectProblem: 'studio-action',
    signOut: 'studio-action'
  }
})

/** Normalizes structured problems or fallback raw error lines without regex language rewriting. */
function resolveProblems(
  items: readonly IStudioProblemItem[] | undefined,
  errorText: string | undefined
): readonly IStudioProblemItem[] {
  if (items && items.length > 0) return items
  if (!errorText || errorText.trim() === '') return []
  return errorText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((message) => ({ message }))
}

/** Reference-matched 48px 天枢 editor top bar with tooltips, device width, Publish, and avatar menu. */
export function StudioEditorBar(props: IEditorBarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [problemsOpen, setProblemsOpen] = useState(false)
  const isZh = props.locale === 'zh'
  const catalog = studioMessages[props.locale ?? 'en'] ?? studioMessages.en
  const phase = props.statusPhase ?? 'idle'
  const problems = resolveProblems(props.problems, props.errorText)
  const dotClass =
    phase === 'error' || problems.length > 0
      ? 'bg-destructive'
      : phase === 'writing'
        ? 'bg-amber-400'
        : 'bg-emerald-500'
  const syncText =
    phase === 'error'
      ? catalog.statusError
      : phase === 'writing'
        ? catalog.statusSaving
        : isZh
          ? '正常'
          : catalog.statusSaved
  const activeWidth: IStudioDeviceWidth = props.deviceWidth ?? 'desktop'

  return (
    <header
      {...(props.attrs as object)}
      style={props.style}
      className="relative col-span-3 flex h-12 items-center gap-2 overflow-visible border-b border-border bg-sidebar px-3 text-xs"
    >
      <EditorBarCrumbs
        brandLabel={catalog.brand}
        projectId={props.projectId}
        projectTitle={props.projectTitle}
        pageId={props.pageId}
        pageTitle={props.pageTitle}
        pageOptions={props.pageOptions}
        addPageLabel={catalog.addPage}
        readOnly={props.readOnly}
        readOnlyLabel={catalog.readOnlyBadge}
        options={props.projectOptions ?? []}
        onSwitchTarget={props.onSwitchTarget}
        onSwitchPage={props.onSwitchPage}
        onAddPage={props.onAddPage}
      />
      <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />
      <StudioTip
        name={isZh ? '交互模式' : 'Interaction Mode'}
        description={
          isZh
            ? '切换画布点击选中与拖拽移动模式'
            : 'Switch between selecting nodes and dragging on canvas'
        }
        shortcut="V"
      >
        <div data-testid="seg-mode" className="shrink-0">
          <TianshuSegmentedControl
            ariaLabel={catalog.selectMode}
            value={props.selectMode !== false ? 'select' : 'drag'}
            items={[
              { id: 'select', label: catalog.selectMode },
              { id: 'drag', label: catalog.dragMode }
            ]}
            onChange={(id) => props.onSelectModeChange?.(id === 'select')}
          />
        </div>
      </StudioTip>
      <StudioTip
        name={isZh ? '网格吸附' : 'Grid Snapping'}
        description={
          isZh
            ? '开启 8px 对齐网格或切换自由定位（按住 Alt 临时关闭）'
            : 'Snap layout to 8px grid or free placement (hold Alt to bypass)'
        }
        shortcut="G"
      >
        <div data-testid="seg-snap" className="shrink-0">
          <TianshuSegmentedControl
            ariaLabel={catalog.gridLabel}
            value={props.showGrid !== false ? 'grid' : 'free'}
            items={[
              { id: 'grid', label: catalog.gridLabel },
              { id: 'free', label: catalog.freeSnap }
            ]}
            onChange={(id) => props.onShowGridChange?.(id === 'grid')}
          />
        </div>
      </StudioTip>
      <div className="inline-flex shrink-0 items-center gap-1">
        <StudioTip
          name={catalog.undo}
          description={isZh ? '撤销上一步页面修改' : 'Undo the last page edit'}
          shortcut="⌘Z"
          disabledReason={
            props.undoDisabled ? (isZh ? '暂无可撤销的历史记录' : 'Nothing to undo yet') : undefined
          }
        >
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={props.undoDisabled}
            aria-label={catalog.undo}
            className="size-8 rounded-[6px]"
            onClick={() => props.onUndo?.()}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
          </Button>
        </StudioTip>
        <StudioTip
          name={catalog.redo}
          description={isZh ? '重做已撤销的页面修改' : 'Redo the previously undone edit'}
          shortcut="⇧⌘Z"
          disabledReason={
            props.redoDisabled ? (isZh ? '暂无可重做的历史记录' : 'Nothing to redo') : undefined
          }
        >
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={props.redoDisabled}
            aria-label={catalog.redo}
            className="size-8 rounded-[6px]"
            onClick={() => props.onRedo?.()}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="m15 14 5-5-5-5" />
              <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
            </svg>
          </Button>
        </StudioTip>
      </div>
      <StudioTip
        name={isZh ? '画布宽度' : 'Device Width'}
        description={
          isZh
            ? '切换桌面 (1280px)、平板 (768px) 或手机 (390px) 画布视口'
            : 'Preview canvas at Desktop (1280px), Tablet (768px), or Mobile (390px)'
        }
      >
        <div data-testid="seg-device-width" className="shrink-0">
          <TianshuSegmentedControl
            ariaLabel={isZh ? '画布宽度' : 'Device Width'}
            value={activeWidth}
            items={[
              { id: 'desktop', label: '1280' },
              { id: 'tablet', label: '768' },
              { id: 'mobile', label: '390' }
            ]}
            onChange={(id) => props.onDeviceWidthChange?.(id as IStudioDeviceWidth)}
          />
        </div>
      </StudioTip>
      {problems.length > 0 ? (
        <div className="relative ml-auto shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="editor-problems-btn"
            aria-expanded={problemsOpen}
            className="h-7 rounded-[6px] border-destructive/40 px-2 text-xs text-destructive"
            onClick={() => setProblemsOpen((prev) => !prev)}
          >
            <span className="size-1.5 rounded-full bg-destructive" />
            <span>
              {isZh
                ? `${problems.length} 个问题`
                : `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}`}
            </span>
          </Button>
          {problemsOpen ? (
            <div
              role="alert"
              data-testid="editor-problems-popover"
              className="absolute right-0 top-9 z-50 flex w-80 flex-col gap-1.5 rounded-lg border border-border bg-popover p-3 text-xs text-popover-foreground shadow-lg"
            >
              <div className="font-semibold text-foreground">
                {isZh ? '项目问题' : 'Project Problems'}
              </div>
              <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-[11px] text-muted-foreground">
                {problems.map((item, idx) => (
                  <li key={`${idx}-${item.message}`} className="rounded bg-muted/50 px-2 py-1">
                    {item.nodeAddress ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        className="h-auto w-full justify-start whitespace-normal px-0 py-0 text-left text-[11px]"
                        onClick={() => {
                          props.onSelectProblem?.({ id: item.nodeAddress!, scroll: true })
                          setProblemsOpen(false)
                        }}
                      >
                        {item.message}
                      </Button>
                    ) : (
                      <span>{item.message}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      <StudioTip
        name={syncText}
        description={
          isZh ? '页面草稿与目录服务的实时同步状态' : 'Live persistence & preview paint status'
        }
      >
        <span
          data-write-phase={phase}
          data-write-ms={props.lastWriteMs ?? ''}
          data-paint-ms={props.paintMs ?? ''}
          className={`${problems.length > 0 ? '' : 'ml-auto'} inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground`}
        >
          <span className={`size-1.5 rounded-full ${dotClass}`} />
          <span>{phase === 'error' && props.statusDetail ? props.statusDetail : syncText}</span>
        </span>
      </StudioTip>
      <StudioTip
        name={catalog.reload}
        description={isZh ? '强制重新加载实时预览画布' : 'Force reload the live preview iframe'}
        shortcut="⌘R"
      >
        <Button
          type="button"
          size="default"
          variant="outline"
          className="h-8 rounded-[6px] px-2.5 text-xs"
          onClick={() => props.onReload?.()}
        >
          {catalog.reload}
        </Button>
      </StudioTip>
      {props.openUrl ? (
        <StudioTip
          name={catalog.openApp}
          description={isZh ? '在新标签页中打开应用预览' : 'Open the live app preview in a new tab'}
        >
          <Button
            asChild
            size="default"
            variant="outline"
            className="h-8 rounded-[6px] px-2.5 text-xs"
          >
            <a href={props.openUrl} target="_blank" rel="noreferrer">
              {catalog.openApp}
            </a>
          </Button>
        </StudioTip>
      ) : (
        <StudioTip
          name={catalog.openApp}
          description={isZh ? '在新标签页中打开应用预览' : 'Open the live app preview in a new tab'}
          disabledReason={
            isZh ? '当前项目尚未生成可访问的预览地址' : 'Preview URL not available yet'
          }
        >
          <Button
            type="button"
            size="default"
            variant="outline"
            disabled
            className="h-8 rounded-[6px] px-2.5 text-xs"
          >
            {catalog.openApp}
          </Button>
        </StudioTip>
      )}
      <StudioTip
        name={isZh ? '发布' : 'Publish'}
        description={
          isZh
            ? '保存当前修改并刷新最新预览构建'
            : 'Publish current changes and refresh the live build'
        }
        disabledReason={
          props.readOnly
            ? isZh
              ? '只读 Demo 项目无法发布，请先复制到个人空间'
              : 'Read-only Demo project cannot be published'
            : undefined
        }
      >
        <Button
          type="button"
          size="default"
          variant="default"
          disabled={props.readOnly}
          data-testid="editor-publish-btn"
          className="h-8 rounded-[6px] px-3 text-xs font-medium"
          onClick={() => (props.onPublish ?? props.onReload)?.()}
        >
          {isZh ? '发布' : 'Publish'}
        </Button>
      </StudioTip>
      {props.children}
      <div className="relative shrink-0">
        <StudioTip
          name={isZh ? '偏好设置（主题与语言）' : 'Preferences (Theme & Language)'}
          description={isZh ? '切换深浅主题与界面语言' : 'Switch color theme and display language'}
        >
          <Button
            type="button"
            size="icon"
            variant="outline"
            data-testid="editor-avatar-menu"
            aria-label={isZh ? '账户与偏好设置' : 'Account & Preferences'}
            aria-expanded={menuOpen}
            className="size-8 rounded-[6px] font-semibold"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {(
              (props.userName || props.userEmail || props.projectTitle || catalog.brand)
                .trim()
                .slice(0, 1) || '?'
            ).toUpperCase()}
          </Button>
        </StudioTip>
        {menuOpen ? (
          <div
            data-testid="editor-avatar-popover"
            className="absolute right-0 top-10 z-50 flex w-60 flex-col gap-2 rounded-lg border border-border bg-popover p-2 text-xs text-popover-foreground shadow-lg"
          >
            {props.userName || props.userEmail ? (
              <>
                <div className="flex flex-col gap-0.5 px-2.5 py-2">
                  {props.userName ? (
                    <span
                      data-testid="editor-avatar-name"
                      className="truncate font-semibold text-foreground"
                    >
                      {props.userName}
                    </span>
                  ) : null}
                  {props.userEmail ? (
                    <span
                      data-testid="editor-avatar-email"
                      className="truncate text-[11px] text-muted-foreground"
                    >
                      {props.userEmail}
                    </span>
                  ) : null}
                </div>
                <div className="mx-2 h-px bg-border" />
              </>
            ) : null}
            <div className="flex flex-col gap-1 px-2 py-1">
              <span className="text-[11px] font-medium text-muted-foreground">
                {isZh ? '主题' : 'Theme'}
              </span>
              <Select
                value={props.themeMode ?? 'system'}
                onValueChange={(v) => props.onThemeChange?.(v)}
              >
                <SelectTrigger
                  size="sm"
                  data-testid="theme-select"
                  className="h-8 w-full rounded-[6px] text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(props.themeOptions ?? []).map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1 px-2 py-1">
              <span className="text-[11px] font-medium text-muted-foreground">
                {isZh ? '语言' : 'Language'}
              </span>
              <Select value={props.locale ?? 'en'} onValueChange={(v) => props.onLocaleChange?.(v)}>
                <SelectTrigger
                  size="sm"
                  data-testid="locale-select"
                  className="h-8 w-full rounded-[6px] text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en" className="text-xs">
                    English (EN)
                  </SelectItem>
                  <SelectItem value="zh" className="text-xs">
                    简体中文
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            {props.onSignOut ? (
              <>
                <div className="mx-2 h-px bg-border" />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-testid="editor-signout-btn"
                  className="h-8 w-full justify-start px-2.5 text-xs text-destructive hover:text-destructive"
                  onClick={() => {
                    setMenuOpen(false)
                    props.onSignOut?.()
                  }}
                >
                  {isZh ? '退出登录' : 'Sign out'}
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  )
}
