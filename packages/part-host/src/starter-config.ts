/**
 * Starter project configuration (`@migaia/part-host`): the plugins and the `part.config.ts` source
 * a new project starts with. The service seeds it into preset starters, and `createUnit` writes it
 * with the first page of a project that has no config yet, so that page's root part resolves.
 */

/**
 * Plugins every starter project enables: UI parts, layout, routing, the app shell and React
 * contexts. The admin starter adds `devtools` on top.
 */
export const STARTER_PLUGINS = ['shadcn', 'layout', 'router', 'shell', 'context-react'] as const

/** Source of a `part.config.ts` enabling `plugins` with the starter router and HTTP client. */
export function starterConfigSource(plugins: readonly string[]): string {
  return [
    "import { defineProjectConfig } from '@migaia/part-host'",
    '',
    'export default defineProjectConfig({',
    '  plugins: [',
    plugins.map((plugin) => `    '${plugin}'`).join(',\n'),
    '  ],',
    "  router: 'react-router',",
    "  http: 'xhr'",
    '})',
    ''
  ].join('\n')
}
