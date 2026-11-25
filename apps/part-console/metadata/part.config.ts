/**
 * Console metadata project configuration enabling shared `shadcn`, `layout`, `router`, `workbench`,
 * and interchangeable state/query plugins for `apps/part-console`.
 */
import { defineProjectConfig } from '@migaia/part-host'

export default defineProjectConfig({
  plugins: [
    'shadcn',
    'layout',
    'router',
    'workbench',
    'query-tanstack',
    'query-ahooks',
    'store-zustand',
    'form-mini'
  ],
  router: 'react-router'
})
