import { defineStore } from '@migaia/part-host'

/** UI filters of the order list. */
export default defineStore({ initial: 'initial', scope: 'page' })

/** `all` shows every status. */
export const initial = { status: 'all' as string }
