/** Inline "+ Page" popover trigger and form for `EditorBarCrumbs`. */
import { useState } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { normalizeUiLocale } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'
import type { ISelectOption } from '../../studio-helpers/types.ts'

/** Payload emitted when the user submits the inline "+ Page" form. */
export type IAddPageRequest = {
  readonly pageId: string
  readonly route: string
  readonly title?: string
}

/** Strict kebab-case slug pattern matching `POST /__part/page` validation. */
const PAGE_ID_PATTERN = /^[a-z][a-z0-9-]*$/

/** Computes a non-colliding default page slug (`page-1`, `page-2`, …) for the add-page form. */
function nextDefaultPageId(pages: readonly ISelectOption[]): string {
  /** Existing page ids for O(1) collision checks. */
  const existing = new Set(pages.map((p) => p.value))
  let index = pages.length + 1
  while (existing.has(`page-${index}`)) index += 1
  return `page-${index}`
}

/** Props accepted by `AddPagePopover`. */
type IAddPagePopoverProps = {
  readonly pages: readonly ISelectOption[]
  readonly label?: string
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onAddPage: (detail?: IAddPageRequest) => void
}

/**
 * Renders the "+ Page" toolbar trigger (disabled with reason in read-only mode) and inline creation
 * popover.
 */
export function AddPagePopover(props: IAddPagePopoverProps) {
  /** Active studio message catalog for trigger tooltip and popover form labels. */
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  /** Whether the inline creation popover is currently open. */
  const [open, setOpen] = useState(false)
  /** Draft kebab-case page identifier. */
  const [draftId, setDraftId] = useState('')
  /** Draft page route path. */
  const [draftRoute, setDraftRoute] = useState('')
  /** Optional draft human-readable page title. */
  const [draftTitle, setDraftTitle] = useState('')
  /** Validation message shown when the entered page id is invalid. */
  const [draftError, setDraftError] = useState('')

  return (
    <div className="relative shrink-0">
      <StudioTip
        name={props.label ?? catalog.addPage}
        description={catalog.addPageDesc}
        disabledReason={props.readOnly ? catalog.addPageReadOnlyReason : undefined}
      >
        <Button
          type="button"
          size="default"
          variant="outline"
          disabled={Boolean(props.readOnly)}
          aria-expanded={open}
          data-testid="editor-add-page-btn"
          className="h-8 shrink-0 rounded-[6px] px-2 text-[11px] disabled:cursor-not-allowed disabled:opacity-45"
          onClick={() => {
            if (props.readOnly) return
            if (open) {
              setOpen(false)
              return
            }
            const suggested = nextDefaultPageId(props.pages)
            setDraftId(suggested)
            setDraftRoute(`/${suggested}`)
            setDraftTitle('')
            setDraftError('')
            setOpen(true)
          }}
        >
          {props.label ?? catalog.addPage}
        </Button>
      </StudioTip>
      {open && !props.readOnly ? (
        <div
          role="dialog"
          aria-label={catalog.addPageTitle}
          data-testid="editor-add-page-popover"
          className="absolute left-0 top-10 z-50 flex w-72 flex-col gap-2.5 rounded-lg border border-border bg-popover p-3 text-xs text-popover-foreground shadow-lg"
        >
          <div className="font-semibold text-foreground">{catalog.addPageTitle}</div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="add-page-id-input"
              className="text-[11px] font-medium text-muted-foreground"
            >
              {catalog.addPageIdLabel}
            </label>
            <Input
              id="add-page-id-input"
              data-testid="add-page-id-input"
              value={draftId}
              onChange={(e) => {
                const next = e.target.value
                setDraftId(next)
                if (draftRoute === '' || draftRoute === `/${draftId.trim()}`) {
                  setDraftRoute(next.trim() ? `/${next.trim()}` : '')
                }
                if (draftError) setDraftError('')
              }}
              className="h-8 font-mono text-xs"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="add-page-route-input"
              className="text-[11px] font-medium text-muted-foreground"
            >
              {catalog.addPageRouteLabel}
            </label>
            <Input
              id="add-page-route-input"
              data-testid="add-page-route-input"
              value={draftRoute}
              onChange={(e) => setDraftRoute(e.target.value)}
              className="h-8 font-mono text-xs"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="add-page-title-input"
              className="text-[11px] font-medium text-muted-foreground"
            >
              {catalog.addPageNameLabel}
            </label>
            <Input
              id="add-page-title-input"
              data-testid="add-page-title-input"
              value={draftTitle}
              placeholder={catalog.pageTitlePlaceholder}
              onChange={(e) => setDraftTitle(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
          {draftError ? (
            <div role="alert" data-testid="add-page-error" className="text-[11px] text-destructive">
              {draftError}
            </div>
          ) : null}
          <div className="flex items-center justify-end gap-1.5 pt-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              data-testid="add-page-cancel-btn"
              className="h-7 rounded-[6px] px-2.5 text-xs"
              onClick={() => setOpen(false)}
            >
              {catalog.addPageCancelBtn}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="add-page-submit-btn"
              className="h-7 rounded-[6px] px-2.5 text-xs font-medium"
              onClick={() => {
                const cleanId = draftId.trim()
                if (!PAGE_ID_PATTERN.test(cleanId)) {
                  setDraftError(catalog.addPageIdHint)
                  return
                }
                const cleanRoute = draftRoute.trim() || `/${cleanId}`
                const cleanTitle = draftTitle.trim()
                setOpen(false)
                setDraftError('')
                props.onAddPage({
                  pageId: cleanId,
                  route: cleanRoute.startsWith('/') ? cleanRoute : `/${cleanRoute}`,
                  ...(cleanTitle.length > 0 ? { title: cleanTitle } : {})
                })
              }}
            >
              {catalog.addPageCreateBtn}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
