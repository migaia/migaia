/**
 * Shadcn toast close part (`shadcn:toast-close`): the cross button that dismisses the enclosing
 * `shadcn:toast`. Metadata leaves it out for a toast that must stay until its timer runs out.
 */
import { useContext } from 'react'
import { X } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { ToastScope } from '../../toast-scope.ts'

/** Props accepted by `ShadcnToastClose`. */
type IShadcnToastCloseProps = {
  readonly ariaLabel?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnToastClose',
  props: { ariaLabel: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:toast' }] },
    category: 'feedback',
    title: { zh: '关闭提示', en: 'Toast close' },
    label: 'Toast close',
    description: { zh: '关闭所在提示的按钮', en: 'Cross button dismissing its toast.' },
    examples: [
      {
        ariaLabel: { zh: '关闭', en: 'Dismiss' },
        className: 'self-center',
        testId: 'shadcn-toast-close'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Cross button dismissing the enclosing toast. */
export function ShadcnToastClose(props: IShadcnToastCloseProps) {
  /** Enclosing toast. */
  const scope = useContext(ToastScope)
  return (
    <button
      type="button"
      data-slot="toast-close"
      aria-label={props.ariaLabel}
      className={`rounded-md p-0.5 opacity-70 hover:opacity-100 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.dismiss()}
    >
      <X aria-hidden className="size-3.5" />
    </button>
  )
}
