import { defineProjectConfig } from '@migaia/part-host'

/**
 * Acme Commerce Back Office project configuration enabling workspace Tianshu plugins and shared
 * ui-lib.
 */
export default defineProjectConfig({
  plugins: [
    'shadcn',
    'layout',
    'motion',
    'graphics',
    'chart-echarts',
    'chart-vega',
    'chart-lightweight',
    'chart-recharts',
    'router',
    'shell',
    'devtools',
    'hooks-react',
    'hooks-ahooks',
    'store-zustand',
    'context-react',
    'query-tanstack',
    'query-ahooks',
    'store-jotai',
    'form-rhf',
    'form-mini',
    './plugins/demo-backend'
  ],
  libraries: {
    'ui-lib': '../ui-lib'
  },
  router: 'react-router',
  boot: {
    hooks: [{ helper: 'agent-bridge', run: 'installAgentBridge' }]
  },
  http: 'xhr',
  pluginOptions: {
    shell: {
      dialogPart: 'shadcn:dialog',
      errorVariant: 'banner'
    }
  }
})
