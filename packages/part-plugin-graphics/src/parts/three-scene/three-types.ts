/**
 * Minimal local TypeScript contracts for the subset of `three` (`three@0.187.0`) used by
 * `graphics:three-scene`. Avoids requiring `@types/three` while keeping strict typing intact.
 */

/** Minimal 3D Euler-like rotation vector on a Three.js Object3D. */
export type IThreeEuler = {
  x: number
  y: number
  z: number
}

/** Minimal 3D position vector on a Three.js Object3D. */
export type IThreeVector3 = {
  x: number
  y: number
  z: number
  set(x: number, y: number, z: number): IThreeVector3
}

/** Minimal disposable Three.js BufferGeometry contract. */
export type IThreeGeometry = {
  dispose(): void
}

/** Minimal disposable Three.js Material contract. */
export type IThreeMaterial = {
  color?: { set(value: string | number): void }
  dispose(): void
}

/** Minimal Three.js Object3D node added to a scene. */
export type IThreeObject3D = {
  readonly position: IThreeVector3
  readonly rotation: IThreeEuler
}

/** Minimal Three.js Mesh node combining geometry and material. */
export type IThreeMesh = IThreeObject3D & {
  readonly geometry: IThreeGeometry
  readonly material: IThreeMaterial
}

/** Minimal Three.js Scene graph container. */
export type IThreeScene = {
  add(object: IThreeObject3D): void
}

/** Minimal Three.js PerspectiveCamera contract. */
export type IThreeCamera = IThreeObject3D & {
  aspect: number
  updateProjectionMatrix(): void
}

/** Minimal Three.js WebGLRenderer contract. */
export type IThreeRenderer = {
  setPixelRatio(ratio: number): void
  setSize(width: number, height: number, updateStyle?: boolean): void
  render(scene: IThreeScene, camera: IThreeCamera): void
  dispose(): void
}

/** Minimal typed surface of the lazily imported `three` ES module. */
export type IThreeModule = {
  readonly Scene: new () => IThreeScene
  readonly PerspectiveCamera: new (
    fov: number,
    aspect: number,
    near: number,
    far: number
  ) => IThreeCamera
  readonly WebGLRenderer: new (params: {
    readonly canvas: HTMLCanvasElement
    readonly antialias?: boolean
    readonly alpha?: boolean
  }) => IThreeRenderer
  readonly BoxGeometry: new (w?: number, h?: number, d?: number) => IThreeGeometry
  readonly IcosahedronGeometry: new (radius?: number, detail?: number) => IThreeGeometry
  readonly TorusKnotGeometry: new (radius?: number, tube?: number) => IThreeGeometry
  readonly MeshStandardMaterial: new (params: {
    readonly color: string
    readonly roughness?: number
    readonly metalness?: number
  }) => IThreeMaterial
  readonly Mesh: new (geometry: IThreeGeometry, material: IThreeMaterial) => IThreeMesh
  readonly AmbientLight: new (color: number, intensity?: number) => IThreeObject3D
  readonly DirectionalLight: new (color: number, intensity?: number) => IThreeObject3D
}
