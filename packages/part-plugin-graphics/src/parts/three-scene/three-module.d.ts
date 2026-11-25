/**
 * Ambient module declaration binding `import('three')` to our minimal local `IThreeModule` contract
 * without installing `@types/three`.
 */
declare module 'three' {
  export const Scene: import('./three-types.ts').IThreeModule['Scene']
  export const PerspectiveCamera: import('./three-types.ts').IThreeModule['PerspectiveCamera']
  export const WebGLRenderer: import('./three-types.ts').IThreeModule['WebGLRenderer']
  export const BoxGeometry: import('./three-types.ts').IThreeModule['BoxGeometry']
  export const IcosahedronGeometry: import('./three-types.ts').IThreeModule['IcosahedronGeometry']
  export const TorusKnotGeometry: import('./three-types.ts').IThreeModule['TorusKnotGeometry']
  export const MeshStandardMaterial: import('./three-types.ts').IThreeModule['MeshStandardMaterial']
  export const Mesh: import('./three-types.ts').IThreeModule['Mesh']
  export const AmbientLight: import('./three-types.ts').IThreeModule['AmbientLight']
  export const DirectionalLight: import('./three-types.ts').IThreeModule['DirectionalLight']
}
