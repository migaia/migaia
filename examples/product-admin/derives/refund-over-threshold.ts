import { defineDerive } from '@migaia/part-host'

/** Refund amount above which a supervisor must approve. */
export const REFUND_APPROVAL_THRESHOLD = 500

/** Binding parameters of `refund-over-threshold`: the refund amount. */
type IRefundParams = { readonly amount?: number }

/** True when the refund amount in `params` needs a supervisor's approval; reads no store. */
export function refundOverThreshold(
  inputs: Readonly<Record<string, never>>,
  params?: IRefundParams
): boolean {
  void inputs
  return (params?.amount ?? 0) > REFUND_APPROVAL_THRESHOLD
}

/** Transition condition of the refund approval flow's submit step. */
export default defineDerive({ reads: [], compute: 'refundOverThreshold' })
