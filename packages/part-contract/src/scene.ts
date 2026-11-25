import { isRecord } from './record.ts'
import type { IJsonSchema } from './types.ts'

/** A point or direction in scene space. */
export type IVector3 = readonly [number, number, number]

/** Camera of a scene document. */
export type ISceneCamera = {
  readonly kind: 'perspective' | 'orthographic'
  readonly position: IVector3
  readonly target?: IVector3
  readonly fov?: number
}

/** One light of a scene document. */
export type ISceneLight = {
  readonly kind: 'ambient' | 'directional' | 'point'
  readonly color?: string
  readonly intensity?: number
  readonly position?: IVector3
}

/** One node of a scene document; `model` geometry needs `url`. */
export type ISceneNode = {
  readonly id: string
  readonly geometry: {
    readonly kind: 'box' | 'sphere' | 'plane' | 'model'
    readonly size?: IVector3
    readonly radius?: number
    readonly url?: string
  }
  readonly material?: {
    readonly color?: string
    readonly metalness?: number
    readonly roughness?: number
    readonly map?: string
  }
  readonly transform?: {
    readonly position?: IVector3
    readonly rotation?: IVector3
    readonly scale?: IVector3
  }
  readonly children?: readonly ISceneNode[]
}

/**
 * Engine-neutral 3D scene document. Parts that render scenes (a metadata preview, or a project's
 * own three.js part) take it as a prop; node ids are unique across the whole document.
 */
export type ISceneDocument = {
  readonly camera: ISceneCamera
  readonly lights?: readonly ISceneLight[]
  readonly nodes: readonly ISceneNode[]
}

/** One scene problem: dot path inside the document and a message. */
export type ISceneIssue = { readonly path: string; readonly message: string }

/** Scene problem messages; stable text shown in editors and doctor output. */
export const SceneIssueText = {
  /** The document or a nested value is not the expected object. */
  shape: 'expected an object of the scene document shape',
  /** A vector is not three finite numbers. */
  vector: 'expected three finite numbers',
  /** An enumerated field has an unknown value. */
  kind: 'unknown kind',
  /** A node id repeats another node's id. */
  duplicateId: 'node id is not unique in the document',
  /** A `model` geometry has no `url`. */
  modelUrl: 'model geometry needs url',
  /** A numeric field is not a finite number. */
  number: 'expected a finite number',
  /** A text field is not a string. */
  text: 'expected a string'
} as const

/** JSON Schema of a three-number vector. */
const VECTOR_SCHEMA = { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 }

/** JSON Schema of a scene node; children reference it through `$defs`. */
const NODE_SCHEMA = {
  type: 'object',
  required: ['id', 'geometry'],
  properties: {
    id: { type: 'string' },
    geometry: {
      type: 'object',
      required: ['kind'],
      properties: {
        kind: { enum: ['box', 'sphere', 'plane', 'model'] },
        size: VECTOR_SCHEMA,
        radius: { type: 'number' },
        url: { type: 'string' }
      }
    },
    material: {
      type: 'object',
      properties: {
        color: { type: 'string' },
        metalness: { type: 'number' },
        roughness: { type: 'number' },
        map: { type: 'string' }
      }
    },
    transform: {
      type: 'object',
      properties: { position: VECTOR_SCHEMA, rotation: VECTOR_SCHEMA, scale: VECTOR_SCHEMA }
    },
    children: { type: 'array', items: { $ref: '#/$defs/node' } }
  }
}

/**
 * JSON Schema of `ISceneDocument` for catalogs and editors; uniqueness is checked by
 * `validateScene`.
 */
export const SCENE_JSON_SCHEMA: IJsonSchema = Object.freeze({
  $defs: { node: NODE_SCHEMA },
  type: 'object',
  required: ['camera', 'nodes'],
  properties: {
    camera: {
      type: 'object',
      required: ['kind', 'position'],
      properties: {
        kind: { enum: ['perspective', 'orthographic'] },
        position: VECTOR_SCHEMA,
        target: VECTOR_SCHEMA,
        fov: { type: 'number' }
      }
    },
    lights: {
      type: 'array',
      items: {
        type: 'object',
        required: ['kind'],
        properties: {
          kind: { enum: ['ambient', 'directional', 'point'] },
          color: { type: 'string' },
          intensity: { type: 'number' },
          position: VECTOR_SCHEMA
        }
      }
    },
    nodes: { type: 'array', items: { $ref: '#/$defs/node' } }
  }
})

/** Allowed camera kinds; fixed size two. */
const CAMERA_KINDS: ReadonlySet<string> = new Set(['perspective', 'orthographic'])
/** Allowed light kinds; fixed size three. */
const LIGHT_KINDS: ReadonlySet<string> = new Set(['ambient', 'directional', 'point'])
/** Allowed geometry kinds; fixed size four. */
const GEOMETRY_KINDS: ReadonlySet<string> = new Set(['box', 'sphere', 'plane', 'model'])

/** Collects issues of one validation run and the node ids seen so far. */
class SceneCheck {
  /** Issues in document order. */
  readonly issues: ISceneIssue[] = []
  /** Node ids already seen, for the uniqueness check. */
  readonly #ids = new Set<string>()

  /** Records one issue. */
  add(path: string, message: string): void {
    this.issues.push({ path, message })
  }

  /** Checks an optional vector field. */
  vector(value: unknown, path: string, required: boolean): void {
    if (value === undefined && !required) return
    if (
      !Array.isArray(value) ||
      value.length !== 3 ||
      !value.every((item) => typeof item === 'number' && Number.isFinite(item))
    )
      this.add(path, SceneIssueText.vector)
  }

  /** Checks an optional finite number field. */
  number(value: unknown, path: string): void {
    if (value !== undefined && !(typeof value === 'number' && Number.isFinite(value)))
      this.add(path, SceneIssueText.number)
  }

  /** Checks an optional string field. */
  text(value: unknown, path: string): void {
    if (value !== undefined && typeof value !== 'string') this.add(path, SceneIssueText.text)
  }

  /** Records a node id and reports a repeat. */
  id(value: unknown, path: string): void {
    if (typeof value !== 'string') return this.add(path, SceneIssueText.text)
    if (this.#ids.has(value)) this.add(path, SceneIssueText.duplicateId)
    this.#ids.add(value)
  }
}

/** Checks the camera. */
function checkCamera(check: SceneCheck, camera: unknown): void {
  if (!isRecord(camera)) return check.add('camera', SceneIssueText.shape)
  if (typeof camera.kind !== 'string' || !CAMERA_KINDS.has(camera.kind))
    check.add('camera.kind', SceneIssueText.kind)
  check.vector(camera.position, 'camera.position', true)
  check.vector(camera.target, 'camera.target', false)
  check.number(camera.fov, 'camera.fov')
}

/** Checks the light list. */
function checkLights(check: SceneCheck, lights: unknown): void {
  if (lights === undefined) return
  if (!Array.isArray(lights)) return check.add('lights', SceneIssueText.shape)
  lights.forEach((light, position) => {
    /** Path of this light. */
    const path = `lights.${position}`
    if (!isRecord(light)) return check.add(path, SceneIssueText.shape)
    if (typeof light.kind !== 'string' || !LIGHT_KINDS.has(light.kind))
      check.add(`${path}.kind`, SceneIssueText.kind)
    check.text(light.color, `${path}.color`)
    check.number(light.intensity, `${path}.intensity`)
    check.vector(light.position, `${path}.position`, false)
  })
}

/** Checks a node's geometry. */
function checkGeometry(check: SceneCheck, geometry: unknown, path: string): void {
  if (!isRecord(geometry)) return check.add(path, SceneIssueText.shape)
  if (typeof geometry.kind !== 'string' || !GEOMETRY_KINDS.has(geometry.kind))
    check.add(`${path}.kind`, SceneIssueText.kind)
  if (geometry.kind === 'model' && typeof geometry.url !== 'string')
    check.add(`${path}.url`, SceneIssueText.modelUrl)
  check.vector(geometry.size, `${path}.size`, false)
  check.number(geometry.radius, `${path}.radius`)
}

/** Checks a node's material and transform. */
function checkLook(check: SceneCheck, node: Readonly<Record<string, unknown>>, path: string): void {
  if (node.material !== undefined) {
    if (!isRecord(node.material)) check.add(`${path}.material`, SceneIssueText.shape)
    else {
      check.text(node.material.color, `${path}.material.color`)
      check.number(node.material.metalness, `${path}.material.metalness`)
      check.number(node.material.roughness, `${path}.material.roughness`)
      check.text(node.material.map, `${path}.material.map`)
    }
  }
  if (node.transform === undefined) return
  if (!isRecord(node.transform)) return check.add(`${path}.transform`, SceneIssueText.shape)
  for (const key of ['position', 'rotation', 'scale'])
    check.vector(node.transform[key], `${path}.transform.${key}`, false)
}

/** Checks a node list and every subtree; recursion depth equals the scene tree depth. */
function checkNodes(check: SceneCheck, nodes: unknown, path: string): void {
  if (!Array.isArray(nodes)) return check.add(path, SceneIssueText.shape)
  nodes.forEach((node, position) => {
    /** Path of this node. */
    const nodePath = `${path}.${position}`
    if (!isRecord(node)) return check.add(nodePath, SceneIssueText.shape)
    check.id(node.id, `${nodePath}.id`)
    checkGeometry(check, node.geometry, `${nodePath}.geometry`)
    checkLook(check, node, nodePath)
    if (node.children !== undefined) checkNodes(check, node.children, `${nodePath}.children`)
  })
}

/**
 * Validates a scene document. Returns its problems in document order (empty when valid); never
 * throws. One pass over the document; node ids are deduplicated with a Set.
 */
export function validateScene(value: unknown): readonly ISceneIssue[] {
  /** Run state. */
  const check = new SceneCheck()
  if (!isRecord(value)) {
    check.add('', SceneIssueText.shape)
    return check.issues
  }
  checkCamera(check, value.camera)
  checkLights(check, value.lights)
  checkNodes(check, value.nodes, 'nodes')
  return check.issues
}
