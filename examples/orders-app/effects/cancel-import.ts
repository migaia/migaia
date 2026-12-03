import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Cancels any in-flight bulk order upload immediately via `order-import.abort()`. */
export async function cancelOrderImport(ctx: IEffectContext): Promise<void> {
  await ctx.resources['order-import'].abort()
  ctx.stores['import-state'].set({
    phase: 'aborted',
    summary: 'aborted'
  })
}

export default defineEffect({
  title: { zh: '取消批量导入', en: 'Cancel Bulk Import' },
  description: {
    zh: '中止进行中的订单批次上传并将导入状态标记为已取消。',
    en: 'Aborts an in-flight order batch upload and marks the import state as aborted.'
  },
  run: 'cancelOrderImport',
  writes: ['import-state'],
  resources: ['order-import']
})
