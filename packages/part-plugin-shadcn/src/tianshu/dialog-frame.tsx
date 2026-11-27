import { useEffect, useId, type ReactElement, type ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

/** Props for `TianshuDialog`. */
export type ITianshuDialogProps = {
  readonly open: boolean
  readonly title: string
  readonly description?: ReactNode
  readonly onClose?: () => void
  readonly closeOnScrim?: boolean
  readonly backdrop?: ReactNode
  readonly footer?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/** Subscribes to Escape-key presses to dismiss an open modal dialog. */
function subscribeEscapeClose(onClose: () => void): () => void {
  const listener = {
    handleEvent(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
  }
  window.addEventListener('keydown', listener)
  return () => window.removeEventListener('keydown', listener)
}

/** Normative modal dialog (560px max width, 20px body field gap, hairline-separated footer). */
export function TianshuDialog(props: ITianshuDialogProps): ReactElement | null {
  const titleId = useId()
  useEffect(() => {
    if (!props.open || props.onClose === undefined) return
    return subscribeEscapeClose(props.onClose)
  }, [props.open, props.onClose])

  if (!props.open) return null

  return (
    <div
      className="ts-scrim"
      onClick={(event) => {
        if (props.closeOnScrim !== false && event.target === event.currentTarget) {
          props.onClose?.()
        }
      }}
    >
      {props.backdrop !== undefined ? (
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {props.backdrop}
        </div>
      ) : null}
      <div
        className={cn('ts-dialog relative z-[1]', props.className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="ts-dialog-h">
          <h2 id={titleId}>{props.title}</h2>
          {props.description !== undefined ? <p>{props.description}</p> : null}
        </div>
        <div className="ts-dialog-b">{props.children}</div>
        {props.footer !== undefined ? <div className="ts-dialog-f">{props.footer}</div> : null}
      </div>
    </div>
  )
}
