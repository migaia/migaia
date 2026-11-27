/**
 * Console metadata project configuration enabling shared `shadcn`, `graphics`, `layout`, `router`,
 * `studio`, and interchangeable state/query plugins with strict metadata-first enforcement.
 */
import { defineProjectConfig } from '@migaia/part-host'

export default defineProjectConfig({
  plugins: [
    'shadcn',
    'graphics',
    'layout',
    'router',
    'studio',
    'query-tanstack',
    'query-ahooks',
    'store-zustand',
    'form-mini'
  ],
  router: 'react-router',
  strictMetadata: true,
  document: {
    titleTemplate: '%s(天枢)'
  }
})
