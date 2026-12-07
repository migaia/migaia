import { defineFlow } from '@migaia/part-host'

/**
 * Refund approval: a refund is submitted, goes to a supervisor when its amount is over the
 * threshold, is executed, and the customer is notified. The approve and notify steps need the
 * `approval` and `notify` Features, which the `demo-backend` plugin provides.
 */
export default defineFlow({
  title: { zh: '退款审批', en: 'Refund approval' },
  start: 'submit',
  steps: {
    submit: { next: [{ to: 'approve', when: 'refund-over-threshold' }, { to: 'execute' }] },
    approve: { features: ['approval'], next: [{ to: 'execute' }] },
    execute: { next: [{ to: 'notify' }] },
    notify: { features: ['notify'] }
  }
})
