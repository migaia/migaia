/**
 * The React target registers every node a page hands to agents, in production builds too: one
 * `useAgentTarget` call with the node address, part, description, and each declared event's kind
 * and generated handler; nodes inside a list template pass their row. Nodes without `agent` get no
 * registration.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temp project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Generated page module of a project whose home page has declared and undeclared nodes. */
async function emitHomePage(): Promise<string> {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'react-agent-codegen-'))
  roots.push(root)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'agent' }),
    'resources/orders-api.ts': `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'listOrders', advance: 'advanceOrder' }, reads: ['list'] })\nexport async function listOrders(): Promise<{ id: string }[]> { return [] }\nexport async function advanceOrder(): Promise<void> {}\n`,
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { text: 'string' }, events: ['press'], container: true })\nexport function Box() { return null }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'home-root',
        part: 'box',
        children: [
          {
            id: 'home-refresh',
            part: 'box',
            on: { press: { steps: [{ navigate: '/home' }] } },
            agent: { events: ['press'], describe: 'Reload the page' }
          },
          {
            id: 'home-plain',
            part: 'box',
            on: { press: { steps: [{ navigate: '/home' }] } }
          },
          {
            id: 'home-rows',
            part: 'box',
            template: { rows: { resource: 'orders-api.list', select: 'data' }, itemKey: 'id' },
            children: [
              {
                id: 'home-advance',
                part: 'box',
                on: {
                  press: {
                    steps: [{ resource: 'orders-api.advance', args: { id: { $item: 'id' } } }]
                  }
                },
                agent: { events: ['press'] }
              }
            ]
          }
        ]
      }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output folder. */
  const outDir = join(root, '.generated')
  /** Emitted files by absolute path. */
  const emitted = reactTarget.emit(project, buildGraph(project), { outDir, dev: false })
  /** Home page module. */
  const page = [...emitted].find(([path]) => path.includes('home'))?.[1]
  if (page === undefined) throw new Error('no home page module')
  return page
}

describe('agent codegen', () => {
  it('registers declared nodes with address, kind and handler in a production build', async () => {
    /** Generated page. */
    const page = await emitHomePage()
    expect(page).toMatch(
      /useAgentTarget\(obsRef, \{ address: "node:home\/home-refresh", part: "box", describe: "Reload the page", events: \{ press: \{ kind: "ui", run: onPress \} \} \}\)/
    )
    expect(page).toMatch(
      /useAgentTarget\(obsRef, \{ address: "node:home\/home-advance", itemIndex: [^,]+, part: "box", events: \{ press: \{ kind: "write", run: onPress \} \} \}\)/
    )
    expect(page).not.toContain('"node:home/home-plain"')
    expect(page).toContain('useAgentTarget')
    expect(page).toMatch(
      /import \{[^}]*useAgentTarget[^}]*\} from "@migaia\/part-plugin-react\/runtime"|import \{[^}]*useAgentTarget[^}]*\} from '@migaia\/part-plugin-react\/runtime'/
    )
  })
})
