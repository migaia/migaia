/**
 * Form, Visibility (`when`), and List Template structured sub-fields for
 * `StudioLayerExtrasSection`.
 */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { Label } from '@migaia/part-plugin-shadcn/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { Switch } from '@migaia/part-plugin-shadcn/ui/switch'
import type { INodePatch } from '../../studio-helpers/types.ts'
import type { IExtrasLabels, IStructuredDraft } from './motion-hooks.tsx'

/** Renders Form, Visibility (`when`), and List Template structured controls. */
export function FormWhenTemplateFields(props: {
  readonly draft: IStructuredDraft
  readonly catalog: IExtrasLabels
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onDraft: (next: IStructuredDraft) => void
  readonly onPatch?: (patch: INodePatch) => void
}) {
  const { draft, catalog, onDraft, onPatch } = props
  const isZh = props.locale === 'zh'
  const readOnly = Boolean(props.readOnly)
  return (
    <>
      <div data-testid="inspector-form" className="grid gap-4 border-t border-border pt-4">
        <Label className="text-xs font-medium text-foreground">{catalog.formTitle}</Label>
        <div className="grid gap-4">
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.formModel}</span>
            <Input
              value={draft.formModel}
              placeholder="order-form"
              onChange={(e) => onDraft({ ...draft, formModel: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">{catalog.formEngine}</Label>
            <Select
              value={draft.formEngine}
              onValueChange={(v) =>
                onDraft({ ...draft, formEngine: v === 'mini' ? 'mini' : 'rhf' })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder={isZh ? '表单绑定' : 'Standard form'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rhf">{isZh ? '表单绑定' : 'Standard form'}</SelectItem>
                <SelectItem value="mini">{isZh ? '轻量表单' : 'Lightweight form'}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={draft.formLeavePrompt}
              onCheckedChange={(c) => onDraft({ ...draft, formLeavePrompt: c })}
            />
            <span>{catalog.formLeavePrompt}</span>
          </label>
          <Button
            size="default"
            variant="outline"
            disabled={readOnly}
            title={readOnly ? catalog.readOnlyHint : undefined}
            onClick={() =>
              onPatch?.({
                op: 'form',
                value:
                  draft.formModel.trim() === ''
                    ? undefined
                    : {
                        model: draft.formModel.trim(),
                        engine: draft.formEngine,
                        ...(draft.formLeavePrompt ? { leavePrompt: true } : {})
                      },
                immediate: true
              })
            }
          >
            {catalog.apply}
          </Button>
        </div>
      </div>

      <div data-testid="inspector-when" className="grid gap-4 border-t border-border pt-4">
        <Label className="text-xs font-medium text-foreground">{catalog.whenTitle}</Label>
        <div className="grid gap-4">
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.whenStore}</span>
            <Input
              value={draft.whenStore}
              placeholder="ui"
              onChange={(e) => onDraft({ ...draft, whenStore: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.whenField}</span>
            <Input
              value={draft.whenField}
              placeholder="open"
              onChange={(e) => onDraft({ ...draft, whenField: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <Button
            size="default"
            variant="outline"
            disabled={readOnly}
            title={readOnly ? catalog.readOnlyHint : undefined}
            onClick={() => {
              const raw = draft.whenStore.trim()
              const sel = draft.whenField.trim()
              const nextWhen =
                raw && sel
                  ? raw.startsWith('derive:')
                    ? { derive: raw.slice(7), select: sel }
                    : { store: raw, select: sel }
                  : undefined
              onPatch?.({ op: 'when', value: nextWhen as never, immediate: true })
            }}
          >
            {catalog.apply}
          </Button>
        </div>
      </div>

      <div data-testid="inspector-template" className="grid gap-4 border-t border-border pt-4">
        <Label className="text-xs font-medium text-foreground">{catalog.templateTitle}</Label>
        <div className="grid gap-4">
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.tplRowsStore}</span>
            <Input
              value={draft.tplStore}
              placeholder="orders"
              onChange={(e) => onDraft({ ...draft, tplStore: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.tplRowsField}</span>
            <Input
              value={draft.tplField}
              placeholder="rows"
              onChange={(e) => onDraft({ ...draft, tplField: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.tplItemKey}</span>
            <Input
              value={draft.tplItemKey}
              placeholder="id"
              onChange={(e) => onDraft({ ...draft, tplItemKey: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
        </div>
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={draft.tplRowSubscribe}
              onCheckedChange={(c) => onDraft({ ...draft, tplRowSubscribe: c })}
            />
            <span>{catalog.tplRowSubscribe}</span>
          </label>
          <Button
            size="default"
            variant="outline"
            disabled={readOnly}
            title={readOnly ? catalog.readOnlyHint : undefined}
            onClick={() => {
              const raw = draft.tplStore.trim()
              const sel = draft.tplField.trim()
              const rowsBind = raw.startsWith('derive:')
                ? { derive: raw.slice(7), select: sel }
                : { store: raw, select: sel }
              onPatch?.({
                op: 'template',
                value:
                  raw && sel
                    ? {
                        rows: rowsBind as never,
                        itemKey: draft.tplItemKey.trim() || 'id',
                        rowSubscribe: draft.tplRowSubscribe
                      }
                    : undefined,
                immediate: true
              })
            }}
          >
            {catalog.apply}
          </Button>
        </div>
      </div>
    </>
  )
}
