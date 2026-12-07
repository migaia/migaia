/**
 * Every dev preview wraps the app in the problem reporter, whatever plugins the project enables, so
 * the agent can read preview errors; a production build never includes it. The wrapper encloses the
 * returned page of an app without a router, leaving the history listener intact.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import { cleanupTemps, makeTempProject, writeFile } from './helpers/browser-harness.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

/** Generated `app.tsx` of a one-page project without plugins, in dev or production. */
async function appSource(dev: boolean): Promise<string> {
  const root = makeTempProject(temps, 'part-dev-problems-')
  writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'problems' }))
  writeFile(
    root,
    'parts/home.tsx',
    `import { definePart } from '@migaia/part-host'
export function Home() { return <h1>Home</h1> }
export default definePart({ component: 'Home', props: {}, events: [] })
`
  )
  writeFile(
    root,
    'pages/home.json',
    JSON.stringify({ id: 'home', route: '/', root: { id: 'root', part: 'home' } })
  )
  const project = await scanProject(root)
  /** Output folder. */
  const outDir = join(root, '.gen')
  generate(project, buildGraph(project), { outDir, dev }, reactTarget)
  return readFileSync(join(outDir, 'app.tsx'), 'utf8')
}

describe('dev problem reporter wrapper', () => {
  it('wraps the dev app only', async () => {
    /** Dev app source. */
    const dev = await appSource(true)
    expect(dev).toContain('DevProblemReporter')
    // The wrapper goes around the returned page, not into the history listener cleanup.
    expect(dev).toContain("return () => removeEventListener('popstate', onPop)")
    expect(dev).toMatch(/<PluginRoot_0_DevProblemReporter>\s*\{?\s*Page \?/)
    expect(await appSource(false)).not.toContain('DevProblemReporter')
  })
})
