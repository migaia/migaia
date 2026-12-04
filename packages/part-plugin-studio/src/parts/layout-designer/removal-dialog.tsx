/**
 * Confirmation the layout designer shows before it removes a region that still holds page content
 * or shrinks the region count. Composed from the shadcn alert-dialog parts.
 */
import type { ReactElement } from 'react'
import { ShadcnAlertDialog } from '@migaia/part-plugin-shadcn/parts/alert-dialog'
import { ShadcnAlertDialogAction } from '@migaia/part-plugin-shadcn/parts/alert-dialog-action'
import { ShadcnAlertDialogCancel } from '@migaia/part-plugin-shadcn/parts/alert-dialog-cancel'
import { ShadcnAlertDialogContent } from '@migaia/part-plugin-shadcn/parts/alert-dialog-content'
import { ShadcnAlertDialogDescription } from '@migaia/part-plugin-shadcn/parts/alert-dialog-description'
import { ShadcnAlertDialogTitle } from '@migaia/part-plugin-shadcn/parts/alert-dialog-title'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'

/** Props of `RemovalDialog`. */
export type IRemovalDialogProps = {
  /** True while a removal waits for confirmation. */
  readonly open: boolean
  readonly title: string
  readonly description: string
  readonly confirmLabel: string
  readonly cancelLabel: string
  /** Called once when the user cancels, presses Escape or otherwise closes the dialog. */
  readonly onCancel: () => void
  /** Called once when the user confirms the removal. */
  readonly onConfirm: () => void
}

/** Alert dialog asking to confirm a region removal; closing it any other way cancels. */
export function RemovalDialog(props: IRemovalDialogProps): ReactElement {
  return (
    <ShadcnAlertDialog open={props.open} onOpenChange={(open) => open || props.onCancel()}>
      <ShadcnAlertDialogContent>
        <div className="flex flex-col gap-2">
          <ShadcnAlertDialogTitle text={props.title} />
          <ShadcnAlertDialogDescription text={props.description} />
        </div>
        <div className="flex justify-end gap-2">
          <ShadcnAlertDialogCancel>
            <Button variant="outline">{props.cancelLabel}</Button>
          </ShadcnAlertDialogCancel>
          <ShadcnAlertDialogAction onConfirm={props.onConfirm}>
            <Button variant="destructive">{props.confirmLabel}</Button>
          </ShadcnAlertDialogAction>
        </div>
      </ShadcnAlertDialogContent>
    </ShadcnAlertDialog>
  )
}
