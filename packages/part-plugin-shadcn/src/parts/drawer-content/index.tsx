/**
 * Shadcn drawer content part (`shadcn:drawer-content`): a dialog panel docked to one screen edge,
 * with a grab handle when it rises from the bottom. Metadata places it inside a `shadcn:dialog`.
 */
import type { ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Screen edge a drawer docks to. */
type IDrawerDirection = 'top' | 'right' | 'bottom' | 'left'

/** Props accepted by `ShadcnDrawerContent`. */
type IShadcnDrawerContentProps = {
  readonly direction?: IDrawerDirection
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

/** Placement classes per direction; the keys are the four edges of `IDrawerDirection`. */
const DIRECTION_CLASSES: Readonly<Record<IDrawerDirection, string>> = {
  bottom: 'inset-x-0 bottom-0 max-h-[80vh] rounded-t-xl border-t',
  top: 'inset-x-0 top-0 max-h-[80vh] rounded-b-xl border-b',
  left: 'inset-y-0 left-0 w-3/4 max-w-sm border-r',
  right: 'inset-y-0 right-0 w-3/4 max-w-sm border-l'
}

/** Grab-handle classes per direction; only a bottom drawer shows the handle. */
const HANDLE_CLASSES: Readonly<Record<IDrawerDirection, string>> = {
  bottom: 'mx-auto h-1.5 w-12 rounded-full bg-muted',
  top: 'hidden',
  left: 'hidden',
  right: 'hidden'
}

export default definePart({
  escape: { reason: 'wraps Radix Dialog content and overlay', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDrawerContent',
  marker: 'attrs',
  container: true,
  props: {
    direction: { type: 'string', options: ['top', 'right', 'bottom', 'left'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dialog', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '抽屉内容', en: 'Drawer content' },
    label: 'Drawer content',
    description: {
      zh: '停靠在屏幕边缘的对话框面板，放在 shadcn:dialog 内',
      en: 'Dialog panel docked to a screen edge; place it inside shadcn:dialog.'
    },
    examples: [{ direction: 'bottom', className: 'p-6', testId: 'shadcn-drawer-content' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix Dialog panel docked to one screen edge. */
export function ShadcnDrawerContent(props: IShadcnDrawerContentProps) {
  /** Effective edge. */
  const direction = props.direction ?? 'bottom'
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <DialogPrimitive.Content
        data-slot="drawer-content"
        data-direction={direction}
        className={`fixed z-50 flex flex-col gap-3 bg-background p-4 shadow-lg ${DIRECTION_CLASSES[direction]} ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        <div aria-hidden="true" className={HANDLE_CLASSES[direction]} />
        {props.children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
