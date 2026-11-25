/** Canonical error text factories owned by the graphics plugin (`part.graphics`). */

/** Error text for `graphics:*` parts. */
export const graphicsText = {
  /**
   * Thrown by `graphics:three-scene` when its `mesh` is not one it can render (see
   * `GRAPHICS_UNSUPPORTED_MESH`).
   */
  unsupportedMesh(mesh: string): string {
    return `3D asset format "${mesh}" is not supported; use cube, icosahedron or torus`
  }
} as const
