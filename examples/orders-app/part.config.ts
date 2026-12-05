import { defineProjectConfig } from '@migaia/part-host'

/** Project configuration for the Acme Orders application. */
export default defineProjectConfig({
  plugins: [
    'shadcn',
    'layout',
    'motion',
    'graphics',
    'chart-recharts',
    'router',
    'shell',
    'devtools',
    'context-react'
  ],
  router: 'react-router',
  http: 'xhr'
})
