/**
 * Studio project configuration enabling shared `shadcn` + `router` plugins with browser history
 * routing at `/studio/`.
 */
import { defineProjectConfig } from '@migaia/part-host'

export default defineProjectConfig({
  plugins: ['shadcn', 'studio', 'router', 'graphics'],
  router: 'react-router',
  strictMetadata: true
})
