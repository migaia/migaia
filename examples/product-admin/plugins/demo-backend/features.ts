/**
 * Demo Feature objects of the `demo-backend` plugin. They run in the browser without a server: the
 * approval policy answers from the amount alone and notifications are kept in memory. A real
 * backend plugin exports objects of the same shape that call its interfaces.
 */

/** Answer of an approval request. */
export type IApprovalDecision = {
  readonly approved: boolean
  readonly approver: string
}

/** Largest refund the demo supervisor approves without escalation. */
const SUPERVISOR_LIMIT = 5_000

/** Approval interface the refund flow's approve step needs. */
export const approval = {
  /** Asks a supervisor to approve a refund of `amount` for order `orderId`. */
  request(orderId: string, amount: number): Promise<IApprovalDecision> {
    void orderId
    return Promise.resolve({ approved: amount <= SUPERVISOR_LIMIT, approver: 'supervisor' })
  }
}

/** Messages sent through the demo notification Feature, oldest first. */
const sent: string[] = []

/** Notification interface the refund flow's notify step needs. */
export const notify = {
  /** Sends `message` to the order's customer. */
  send(message: string): void {
    sent.push(message)
  },
  /** Messages sent so far, oldest first. */
  sent(): readonly string[] {
    return sent
  }
}
