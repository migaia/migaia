/**
 * Console metadata project configuration enabling shared `shadcn`, `layout`, `router`, `studio`,
 * and interchangeable state/query plugins for `apps/part-console`.
 */
import { defineProjectConfig } from '@migaia/part-host'

export default defineProjectConfig({
  plugins: [
    'shadcn',
    'layout',
    'router',
    'studio',
    'query-tanstack',
    'query-ahooks',
    'store-zustand',
    'form-mini'
  ],
  router: 'react-router'
})
