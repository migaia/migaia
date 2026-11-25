/**
 * Private SDK admission registry for genuine `PartHost` plugin definitions, matching the
 * `WeakMap`-backed cold-definition admission pattern used by `@migaia/rpc-host/sdk`.
 */

/** Discriminator for native `PartHost` plugin kinds. */
export const PartPluginKind = {
  library: 'library',
  target: 'target'
} as const

/** Key union of `PartHost` plugin kinds. */
export type PartPluginKind = keyof typeof PartPluginKind

/** Cold admission metadata recorded for every genuine SDK-created `PartHost` plugin. */
export type IPartPluginMetadata = {
  readonly kind: PartPluginKind
  readonly name: string
}

/** Private table mapping genuine SDK plugin instances to their admission metadata. */
const pluginRegistry = new WeakMap<object, IPartPluginMetadata>()

/** Registers cold admission metadata on a genuine SDK-created plugin object. */
export function registerPartPluginMetadata(plugin: object, metadata: IPartPluginMetadata): void {
  pluginRegistry.set(plugin, Object.freeze({ ...metadata }))
}

/** Reads genuine SDK admission metadata for `plugin`, or `undefined` for forged/unknown objects. */
export function readPartPluginMetadata(plugin: unknown): IPartPluginMetadata | undefined {
  if (typeof plugin !== 'object' || plugin === null) return undefined
  return pluginRegistry.get(plugin)
}
