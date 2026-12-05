/**
 * Asset picker projection: one bind row with the trimmed target prop name and the `{ $asset }`
 * binding of the typed hash, which the bind button passes to `patch-node`.
 */
import { defineDerive } from '@migaia/part-host'

/** Asset picker state of the ui store. */
export function computeAssetView(stores: {
  readonly ui: { readonly assetPropName: string; readonly assetHash: string }
}) {
  /** Prop the asset is bound on. */
  const name = stores.ui.assetPropName.trim()
  /** Typed asset hash. */
  const hash = stores.ui.assetHash.trim()
  return {
    bindRows: [{ name, binding: { $asset: hash }, bindDisabled: name === '' || hash === '' }]
  }
}

export default defineDerive({
  reads: ['ui.assetPropName', 'ui.assetHash'],
  compute: 'computeAssetView'
})
