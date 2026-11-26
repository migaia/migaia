import { defineProjectConfig } from '@migaia/part-host'

/** Project configuration for the Acme Orders demo application. */
export default defineProjectConfig({
  plugins: ['shadcn', 'layout', 'router'],
  router: 'react-router',
  http: 'fetch'
})
