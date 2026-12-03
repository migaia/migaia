/**
 * Connected-point breadcrumb, project/page switcher, and inline add-page trigger for
 * `StudioEditorBar`.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { TianshuMark } from '@migaia/part-plugin-shadcn/tianshu'
import { normalizeUiLocale } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'
import type { ISelectOption } from '../../studio-helpers/types.ts'
import { AddPagePopover, type IAddPageRequest } from './add-page-popover.tsx'

export type { IAddPageRequest }

/**
 * Renders brand mark, connected project/page crumbs, page switcher, add-page trigger, and read-only
 * badge.
 */
export function EditorBarCrumbs(props: {
  readonly brandLabel: string
  readonly projectId?: string
  readonly projectTitle?: string
  readonly pageId?: string
  readonly pageTitle?: string
  readonly pageOptions?: readonly ISelectOption[]
  readonly addPageLabel?: string
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly readOnlyLabel: string
  readonly options: readonly ISelectOption[]
  readonly onSwitchTarget?: (projectId: string) => void
  readonly onSwitchPage?: (pageId: string) => void
  readonly onAddPage?: (detail?: IAddPageRequest) => void
}) {
  /** Available pages for switching and generating default new page slugs. */
  const pages = props.pageOptions ?? []
  /** Active studio message catalog for switcher tooltips. */
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  /** Display label for the currently open page. */
  const activePageLabel =
    props.pageTitle || pages.find((p) => p.value === props.pageId)?.label || props.pageId

  return (
    <>
      <TianshuMark size={18} />
      <span className="sr-only">{props.brandLabel}</span>
      <nav aria-label={props.brandLabel} className="flex min-w-0 items-center gap-2">
        {props.options.length > 1 ? (
          <Select value={props.projectId ?? ''} onValueChange={(v) => props.onSwitchTarget?.(v)}>
            <StudioTip name={catalog.switchProject} description={catalog.switchProjectDesc}>
              <SelectTrigger
                size="default"
                data-testid="target-switch"
                className="h-8 max-w-[180px] rounded-[6px] border-border bg-card px-2 text-xs font-medium text-foreground"
              >
                <SelectValue>{props.projectTitle || props.projectId}</SelectValue>
              </SelectTrigger>
            </StudioTip>
            <SelectContent>
              {props.options.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span
            data-testid="target-switch"
            className="max-w-[180px] truncate font-medium text-muted-foreground"
          >
            {props.projectTitle || props.projectId}
          </span>
        )}
        {props.pageId ? (
          <>
            <span aria-hidden="true" className="h-px w-4 shrink-0 bg-border" />
            {pages.length > 0 ? (
              <Select value={props.pageId} onValueChange={(v) => props.onSwitchPage?.(v)}>
                <StudioTip name={catalog.switchPage} description={catalog.switchPageDesc}>
                  <SelectTrigger
                    size="default"
                    data-testid="page-switch"
                    className="h-8 max-w-[150px] rounded-[6px] border-border bg-card px-2 text-xs font-medium text-foreground"
                  >
                    <SelectValue>{activePageLabel}</SelectValue>
                  </SelectTrigger>
                </StudioTip>
                <SelectContent>
                  {pages.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-foreground">
                <span className="size-1.5 rounded-full bg-primary" />
                {activePageLabel}
              </span>
            )}
            {props.onAddPage ? (
              <AddPagePopover
                pages={pages}
                label={props.addPageLabel}
                locale={props.locale}
                readOnly={props.readOnly}
                onAddPage={props.onAddPage}
              />
            ) : null}
          </>
        ) : null}
        {props.readOnly ? (
          <Badge
            variant="outline"
            data-testid="editor-readonly-badge"
            className="shrink-0 rounded-[6px] text-[10px]"
          >
            {props.readOnlyLabel}
          </Badge>
        ) : null}
      </nav>
    </>
  )
}
