/**
 * Rules are metadata: the numbers, colours, keys and steps a canvas, an editor or a service follows
 * live in a rules unit, each with a name and limits. Nodes bind to them and parts name them, so
 * agents find, read and change one rule by address.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  buildUnitContractSchema,
  checkProject,
  defineRules,
  findInProject,
  HostErrorCode,
  queryImpact,
  ruleValues,
  scanProject
} from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Rules of a map camera. */
const CAMERA = {
  title: { zh: '地图画法', en: 'Map drawing' },
  rules: {
    camera: {
      distance: { title: { zh: '距离', en: 'Distance' }, value: 220, min: 45, max: 1200 },
      mode: { title: { zh: '方式', en: 'Mode' }, value: 'orbit', options: ['orbit', 'pan'] }
    }
  }
}

/** Rules unit source declaring `config`. */
function rules(config: unknown): string {
  return `import { defineRules } from '@migaia/part-host'\nexport default defineRules(${JSON.stringify(config)})\n`
}

/** Project whose map node binds to its own rules, and whose plugin part names library rules. */
function project(own: unknown = CAMERA, binding: unknown = { rules: 'map', select: 'camera' }) {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'rules-units-'))
  roots.push(root)
  const files = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'demo' }),
    'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['./kit'] })\n`,
    'kit/plugin.json': JSON.stringify({ name: 'kit' }),
    'kit/parts/map/index.tsx': `import { definePart } from '@migaia/part-host'\nexport function Map() { return null }\nexport default definePart({ component: 'Map', props: { scene: { type: 'object', rules: 'kit:map' } } })\n`,
    'kit/rules/map.ts': rules(CAMERA),
    'rules/map.ts': rules(own),
    'helpers/zoom.ts': `import { defineHelper } from '@migaia/part-host'\nimport map from '../rules/map.ts'\nexport const distance = map\nexport default defineHelper({})\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'r', part: 'kit:map', bind: { scene: binding } }
    })
  }
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return scanProject(root)
}

describe('rules units', () => {
  it('hand plain values to the code that follows them', () => {
    const values = ruleValues(defineRules(CAMERA))
    expect(values).toEqual({ camera: { distance: 220, mode: 'orbit' } })
  })

  it('are read whole or one rule at a time', async () => {
    const scanned = await project()
    const graph = buildGraph(scanned)
    expect(buildUnitContractSchema(scanned, graph, 'rules:map').config).toMatchObject(CAMERA)
    expect(
      buildUnitContractSchema(scanned, graph, 'rules:map#camera.distance').config
    ).toMatchObject({ value: 220, max: 1200 })
    expect(() => buildUnitContractSchema(scanned, graph, 'rules:map#camera.nope')).toThrow(
      /rules:map#camera/
    )
  })

  it('are found one rule at a time, by name, title or value', async () => {
    const scanned = await project()
    for (const query of ['distance', '距离', '220']) {
      const hits = findInProject(scanned, { query, kind: 'rules' }).items
      expect(hits.map((hit) => hit.address)).toContain('rules:map#camera.distance')
      expect(hits.find((hit) => hit.address === 'rules:map#camera.distance')?.label).toBe(
        'camera.distance = 220 — Distance'
      )
    }
  })

  it('know the nodes and parts that follow them', async () => {
    const graph = buildGraph(await project())
    expect(graph.problems).toEqual([])
    expect(queryImpact(graph, 'rules:map')?.direct.map((entry) => entry.unit.key)).toEqual([
      'helper:zoom',
      'node:home/r'
    ])
    expect(queryImpact(graph, 'rules:kit:map')?.direct.map((entry) => entry.unit.key)).toEqual([
      'part:kit:map'
    ])
  })

  it('report a value outside its limits and a binding to a missing rule', async () => {
    /** Coded findings of a project. */
    const codes = async (scanned: ReturnType<typeof project>) =>
      checkProject(await scanned)
        .filter((finding) => finding.level === 'error')
        .map((finding) => [finding.code, finding.address])
    expect(await codes(project())).toEqual([])
    const far = structuredClone(CAMERA)
    far.rules.camera.distance.value = 5000
    expect(await codes(project(far))).toEqual([
      [HostErrorCode.RULE_INVALID, 'rules:map#camera.distance']
    ])
    const odd = structuredClone(CAMERA)
    odd.rules.camera.mode.value = 'spin'
    expect(await codes(project(odd))).toEqual([
      [HostErrorCode.RULE_INVALID, 'rules:map#camera.mode']
    ])
    const list = {
      title: 'Steps',
      rules: { run: { title: 'Run', value: ['fly', 'jump'], options: ['fly', 'select'] } }
    }
    expect(await codes(project(list, { rules: 'map' }))).toEqual([
      [HostErrorCode.RULE_INVALID, 'rules:map#run']
    ])
    const graph = buildGraph(await project(CAMERA, { rules: 'map', select: 'light' }))
    expect(graph.problems).toEqual([expect.stringContaining('map#light')])
  })

  it('may describe a service, whose own source is not client app code', async () => {
    /** Package of a service with a metadata folder of rules only. */
    const app = mkdtempSync(join(tmpdir(), 'rules-service-'))
    roots.push(app)
    const files = {
      'src/store.ts': 'export const store = true\n',
      'metadata/part.project.json': JSON.stringify({ org: 'acme', project: 'service' }),
      'metadata/rules/map.ts': rules(CAMERA)
    }
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(app, path)), { recursive: true })
      writeFileSync(join(app, path), content)
    }
    const scanned = await scanProject(join(app, 'metadata'))
    expect(checkProject(scanned, { strict: true })).toEqual([])
  })
})
