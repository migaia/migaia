/**
 * Shadcn sheet content part (`shadcn:sheet-content`): a dialog panel that slides in from one side
 * of the screen. Metadata places it inside a `shadcn:dialog` root.
 */
import type { ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Screen edge a sheet attaches to. */
type ISheetSide = 'top' | 'right' | 'bottom' | 'left'

/** Props accepted by `ShadcnSheetContent`. */
type IShadcnSheetContentProps = {
  readonly side?: ISheetSide
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

/** Placement classes per side; the keys are the four sides of `ISheetSide`. */
const SIDE_CLASSES: Readonly<Record<ISheetSide, string>> = {
  right: 'inset-y-0 right-0 h-full w-3/4 max-w-sm border-l',
  left: 'inset-y-0 left-0 h-full w-3/4 max-w-sm border-r',
  top: 'inset-x-0 top-0 border-b',
  bottom: 'inset-x-0 bottom-0 border-t'
}

export default definePart({
  escape: { reason: 'wraps Radix Dialog content and overlay', kind: 'third-party' },
  library: 'shadcn',
  styles: ['shadcn:drawer-panel'],
  component: 'ShadcnSheetContent',
  marker: 'attrs',
  container: true,
  props: {
    side: { type: 'string', options: ['top', 'right', 'bottom', 'left'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dialog', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '侧边抽屉内容', en: 'Sheet content' },
    label: 'Sheet content',
    description: {
      zh: '从屏幕一侧滑入的对话框面板，放在 shadcn:dialog 内',
      en: 'Dialog panel sliding in from one side; place it inside shadcn:dialog.'
    },
    examples: [{ side: 'left', className: 'w-72', testId: 'shadcn-sheet-content' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix Dialog panel attached to one screen side. */
export function ShadcnSheetContent(props: IShadcnSheetContentProps) {
  /** Effective side. */
  const side = props.side ?? 'right'
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <DialogPrimitive.Content
        data-slot="sheet-content"
        data-side={side}
        className={`fixed z-50 flex flex-col gap-4 bg-background p-6 shadow-lg ${SIDE_CLASSES[side]} ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
