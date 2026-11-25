import { describe, expect, it } from 'vitest'
import { checkJsonValue, SCENE_JSON_SCHEMA, validateScene, type ISceneNode } from '../src/index.ts'

/** A valid document: camera, two lights, three nesting levels. */
const scene = {
  camera: { kind: 'perspective', position: [0, 2, 6], target: [0, 0, 0], fov: 50 },
  lights: [
    { kind: 'ambient', intensity: 0.4 },
    { kind: 'directional', position: [3, 5, 2], color: '#ffffff' }
  ],
  nodes: [
    {
      id: 'table',
      geometry: { kind: 'box', size: [2, 0.1, 1] },
      children: [
        {
          id: 'vase',
          geometry: { kind: 'sphere', radius: 0.2 },
          children: [{ id: 'flower', geometry: { kind: 'model', url: '/flower.glb' } }]
        }
      ]
    }
  ]
}

describe('validateScene', () => {
  it('accepts a valid nested document', () => {
    expect(validateScene(scene)).toEqual([])
  })

  it('reports a repeated id at its second occurrence', () => {
    const issues = validateScene({
      ...scene,
      nodes: [...scene.nodes, { id: 'vase', geometry: { kind: 'plane' } }]
    })
    expect(issues).toHaveLength(1)
    expect(issues[0]?.path).toBe('nodes.1.id')
  })

  it('reports a model without url', () => {
    const issues = validateScene({ ...scene, nodes: [{ id: 'm', geometry: { kind: 'model' } }] })
    expect(issues).toHaveLength(1)
    expect(issues[0]?.path).toBe('nodes.0.geometry.url')
  })

  it('reports a non-object input at the root', () => {
    expect(validateScene(42)).toEqual([{ path: '', message: expect.any(String) }])
  })

  it('agrees with SCENE_JSON_SCHEMA on the same documents', () => {
    expect(checkJsonValue(SCENE_JSON_SCHEMA, scene)).toBeUndefined()
    const { camera: _camera, ...noCamera } = scene
    expect(checkJsonValue(SCENE_JSON_SCHEMA, noCamera)).toEqual({ path: 'camera' })
    expect(validateScene(noCamera).map((issue) => issue.path)).toEqual(['camera'])
  })

  it('checks 100 000 nodes in linear time', () => {
    /** Flat node list with one repeated id at the end. */
    const nodes: ISceneNode[] = Array.from({ length: 100_000 }, (_, position) => ({
      id: `n${position}`,
      geometry: { kind: 'box' }
    }))
    nodes.push({ id: 'n7', geometry: { kind: 'box' } })
    const started = performance.now()
    const issues = validateScene({ camera: scene.camera, nodes })
    expect(performance.now() - started).toBeLessThan(1000)
    expect(issues).toEqual([{ path: 'nodes.100000.id', message: expect.any(String) }])
  })

  it('rejects an own __proto__ key under a closed object schema', () => {
    const value = JSON.parse('{"__proto__": {"x": 1}}') as unknown
    expect(
      checkJsonValue({ type: 'object', properties: {}, additionalProperties: false }, value)
    ).toEqual({ path: '__proto__' })
  })
})
