import { defineStore } from '@migaia/part-host'

/** Initial self-hosted Studio workbench state (`<org>/<project>/studio`). */
export const initialStudioState = {
  activeTenant: 'acme',
  activeWorkspace: 'main',
  activeProject: 'demo-app',
  selectedNodeId: 'hero-chart',
  hoveredNodeId: '',
  viewport: 'desktop',
  zoom: 1,
  layoutMode: 'split',
  splitDirection: 'horizontal',
  chartEngine: 'echarts',
  showInspector: true,
  showGraphicsPreview: true,
  propNodeId: 'hero-chart',
  propTitle: 'Revenue Telemetry',
  propHeight: '320',
  propError: '',
  statusMessage: 'studio-ready'
}

export default defineStore({ initial: 'initialStudioState', scope: 'app' })
