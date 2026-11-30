/** Pure parsing and patch-emission helpers for `StudioLayerExtrasSection`. */
import type { IBinding, INode, INodePatch } from '../../studio-helpers/types.ts'
import type { INodeExtrasView } from '../../studio-helpers/types-ext.ts'
import { safeParseJson } from '../../runtime-entry.ts'

/** Local draft strings for the 6 layer-extras fields in `StudioLayerExtrasSection`. */
export type IExtrasDraft = {
  readonly motion: string
  readonly hooks: string
  readonly formModel: string
  readonly formEngine: string
  readonly formDiscriminator: string
  readonly formLeavePrompt: string
  readonly when: string
  readonly tplRows: string
  readonly tplItemKey: string
  readonly tplRowSubscribe: boolean
  readonly tplItemHeight: string
  readonly tplOverscan: string
  readonly tplHeight: string
  readonly chainEvent: string
  readonly chainWhen: string
}

/** Builds initial local form draft values from a derived `INodeExtrasView`. */
export function draftFromView(view: INodeExtrasView | undefined): IExtrasDraft {
  return {
    motion: view?.motionJson ?? '',
    hooks: view?.hooksJson ?? '',
    formModel: view?.formModel ?? '',
    formEngine: view?.formEngine ?? '',
    formDiscriminator: view?.formDiscriminator ?? '',
    formLeavePrompt: view?.formLeavePrompt ?? '',
    when: view?.whenJson ?? '',
    tplRows: view?.templateRowsJson ?? '',
    tplItemKey: view?.templateItemKey ?? '',
    tplRowSubscribe: view?.templateRowSubscribe === true,
    tplItemHeight: view?.templateVirtualItemHeight ?? '',
    tplOverscan: view?.templateVirtualOverscan ?? '',
    tplHeight: view?.templateVirtualHeight ?? '',
    chainEvent: view?.chainWhenEvent ?? view?.eventNames[0] ?? 'press',
    chainWhen: view?.chainWhenJson ?? ''
  }
}

/** Parses optional JSON text and emits a `motion`, `hooks`, or `when` node patch. */
export function commitJsonExtra(
  op: 'motion' | 'hooks' | 'when',
  raw: string,
  onPatch?: (patch: INodePatch) => void
): string {
  /** Trimmed JSON input text. */
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    onPatch?.({ op, value: undefined, immediate: true } as INodePatch)
    return ''
  }
  /** Parsed JSON result. */
  const parsed = safeParseJson(trimmed)
  if (!parsed.ok) return `${op}: ${parsed.error}`
  if (op === 'motion') {
    if (typeof parsed.value !== 'object' || parsed.value === null || Array.isArray(parsed.value)) {
      return 'motion must be a JSON object'
    }
    onPatch?.({ op: 'motion', value: parsed.value as Record<string, unknown>, immediate: true })
    return ''
  }
  if (op === 'hooks') {
    if (!Array.isArray(parsed.value)) return 'hooks must be a JSON array'
    onPatch?.({
      op: 'hooks',
      value: parsed.value as readonly Record<string, unknown>[],
      immediate: true
    })
    return ''
  }
  onPatch?.({ op: 'when', value: parsed.value, immediate: true })
  return ''
}

/** Emits a normalized `form` layer patch from the form inputs. */
export function commitFormExtra(draft: IExtrasDraft, onPatch?: (patch: INodePatch) => void): void {
  /** Trimmed model id (empty clears `node.form`). */
  const model = draft.formModel.trim()
  if (model.length === 0) {
    onPatch?.({ op: 'form', value: undefined, immediate: true })
    return
  }
  /** Constructed form layer config object. */
  const next: Record<string, unknown> = { model }
  if (draft.formEngine.trim().length > 0) next.engine = draft.formEngine.trim()
  if (draft.formDiscriminator.trim().length > 0) next.discriminator = draft.formDiscriminator.trim()
  if (draft.formLeavePrompt.trim().length > 0) {
    next.leavePrompt = draft.formLeavePrompt.trim() === 'true' ? true : draft.formLeavePrompt.trim()
  }
  onPatch?.({ op: 'form', value: next, immediate: true })
}

/** Parses template fields (including `rowSubscribe` and `virtual`) and emits a `template` patch. */
export function commitTemplateExtra(
  draft: IExtrasDraft,
  onPatch?: (patch: INodePatch) => void
): string {
  /** Trimmed rows binding JSON text. */
  const rowsText = draft.tplRows.trim()
  if (rowsText.length === 0) {
    onPatch?.({ op: 'template', value: undefined, immediate: true })
    return ''
  }
  /** Parsed rows binding JSON. */
  const parsed = safeParseJson(rowsText)
  if (!parsed.ok || typeof parsed.value !== 'object' || parsed.value === null) {
    return `template.rows: ${parsed.ok ? 'must be a binding object' : parsed.error}`
  }
  /** Parsed numeric virtual itemHeight, when provided. */
  const itemHeight = Number(draft.tplItemHeight)
  /** Parsed optional virtual overscan count. */
  const overscan = draft.tplOverscan.trim().length > 0 ? Number(draft.tplOverscan) : undefined
  /** Parsed optional virtual viewport height. */
  const height = draft.tplHeight.trim().length > 0 ? Number(draft.tplHeight) : undefined
  /** Constructed `template` layer spec. */
  const tpl: NonNullable<INode['template']> = {
    rows: parsed.value as IBinding,
    ...(draft.tplItemKey.trim().length > 0 ? { itemKey: draft.tplItemKey.trim() } : {}),
    ...(draft.tplRowSubscribe ? { rowSubscribe: true } : {}),
    ...(Number.isFinite(itemHeight) && itemHeight > 0
      ? {
          virtual: {
            itemHeight,
            ...(overscan !== undefined && Number.isFinite(overscan) ? { overscan } : {}),
            ...(height !== undefined && Number.isFinite(height) ? { height } : {})
          }
        }
      : {})
  }
  onPatch?.({ op: 'template', value: tpl, immediate: true })
  return ''
}

/** Parses event-chain `when` condition JSON and emits a `chain-when` patch. */
export function commitChainWhenExtra(
  eventName: string,
  raw: string,
  onPatch?: (patch: INodePatch) => void
): string {
  /** Trimmed event name targeted by the condition. */
  const event = eventName.trim()
  if (event.length === 0) return 'chain event name is required'
  /** Trimmed condition JSON text. */
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    onPatch?.({ op: 'chain-when', event, value: undefined, immediate: true })
    return ''
  }
  /** Parsed JSON condition value. */
  const parsed = safeParseJson(trimmed)
  if (!parsed.ok) return `chain.when: ${parsed.error}`
  onPatch?.({ op: 'chain-when', event, value: parsed.value, immediate: true })
  return ''
}
