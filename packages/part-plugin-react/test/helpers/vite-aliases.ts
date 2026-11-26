/** Shared Vite resolve aliases for temp-dir Chromium rendering tests in `@migaia/part-plugin-react`. */
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'

/** Workspace root directory. */
export const REPO_ROOT = resolve(import.meta.dirname, '../../../..')

/** Node require rooted at `@migaia/part-plugin-react` to resolve `react` and `react-dom`. */
const reactRequire = createRequire(join(REPO_ROOT, 'packages/part-plugin-react/package.json'))

/**
 * Builds ordered Vite `resolve.alias` entries resolving workspace packages and React from temp
 * dirs.
 */
export function buildTestViteAliases(): readonly {
  readonly find: string
  readonly replacement: string
}[] {
  /** Resolved `react` package root directory. */
  const reactDir = dirname(reactRequire.resolve('react/package.json'))
  /** Resolved `react-dom` package root directory. */
  const reactDomDir = dirname(reactRequire.resolve('react-dom/package.json'))
  return [
    { find: 'react/jsx-dev-runtime', replacement: join(reactDir, 'jsx-dev-runtime.js') },
    { find: 'react/jsx-runtime', replacement: join(reactDir, 'jsx-runtime.js') },
    { find: 'react-dom/client', replacement: join(reactDomDir, 'client.js') },
    { find: 'react-dom', replacement: join(reactDomDir, 'index.js') },
    { find: 'react', replacement: join(reactDir, 'index.js') },
    {
      find: '@migaia/part-host',
      replacement: join(REPO_ROOT, 'packages/part-host/dist/define.js')
    },
    {
      find: '@migaia/part-runtime/shell',
      replacement: join(REPO_ROOT, 'packages/part-runtime/dist/shell/index.js')
    },
    {
      find: '@migaia/part-runtime',
      replacement: join(REPO_ROOT, 'packages/part-runtime/dist/index.js')
    },
    {
      find: '@migaia/part-plugin-dom',
      replacement: join(REPO_ROOT, 'packages/part-plugin-dom/dist/index.js')
    },
    {
      find: '@migaia/part-plugin-react/runtime',
      replacement: join(REPO_ROOT, 'packages/part-plugin-react/dist/runtime/index.js')
    },
    {
      find: '@migaia/part-plugin-react/shell',
      replacement: join(REPO_ROOT, 'packages/part-plugin-react/dist/shell/index.js')
    }
  ]
}
