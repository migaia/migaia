/**
 * Project asset picker for the Data panel: lets the user select or enter an uploaded asset hash and
 * bind `{ $asset: '<hash>' }` onto a prop of the currently selected node.
 */
import { useState } from 'react'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** One project asset entry surfaced in the picker. */
type IAssetItem = {
  readonly hash: string
  readonly label?: string
}

/** Props accepted by `AssetPicker`. */
type IAssetPickerProps = {
  readonly assets?: readonly IAssetItem[]
  readonly emptyLabel?: string
  readonly applyLabel?: string
  readonly propPlaceholder?: string
  readonly hashLabel?: string
  readonly locale?: string
  readonly onBindAsset?: (detail: {
    readonly op: 'bind'
    readonly name: string
    readonly binding: { readonly $asset: string }
    readonly immediate: true
  }) => void
} & IRootProps

export default definePart({
  examples: [{ assets: [], emptyLabel: 'No assets', applyLabel: 'Bind' }],
  library: 'studio',
  component: 'AssetPicker',
  props: {
    assets: 'array',
    emptyLabel: 'string',
    applyLabel: 'string',
    propPlaceholder: 'string',
    hashLabel: 'string',
    locale: 'string'
  },
  events: ['bindAsset'],
  eventPayloads: { bindAsset: 'studio-action' }
})

/** Renders project assets and binds `{ $asset: '<hash>' }` onto the chosen prop name. */
export function AssetPicker(props: IAssetPickerProps) {
  const [propName, setPropName] = useState('src')
  const [customHash, setCustomHash] = useState('')
  const assets = props.assets ?? []
  /** Localized studio catalog for fallback labels when explicit props are omitted. */
  const msg = studioMessages[normalizeUiLocale(props.locale)]

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="grid gap-4"
      data-testid="asset-picker"
    >
      <div className="grid gap-4">
        <label className="grid gap-2 text-xs text-muted-foreground">
          <span>{props.propPlaceholder ?? msg.assetPropPlaceholder}</span>
          <Input
            className="h-8 text-xs text-foreground"
            data-testid="asset-prop-input"
            value={propName}
            placeholder="src"
            onChange={(e) => setPropName(e.target.value)}
          />
        </label>
        <label className="grid gap-2 text-xs text-muted-foreground">
          <span>{props.hashLabel ?? msg.assetHashLabel}</span>
          <Input
            className="h-8 font-mono text-xs text-foreground"
            data-testid="asset-hash-input"
            value={customHash}
            placeholder="sha256-..."
            onChange={(e) => setCustomHash(e.target.value)}
          />
        </label>
        <Button
          type="button"
          size="default"
          variant="outline"
          data-testid="asset-bind-btn"
          disabled={propName.trim() === '' || customHash.trim() === ''}
          onClick={() => {
            props.onBindAsset?.({
              op: 'bind',
              name: propName.trim(),
              binding: { $asset: customHash.trim() },
              immediate: true
            })
          }}
        >
          {props.applyLabel ?? msg.assetApplyProp}
        </Button>
      </div>
      {assets.length === 0 ? (
        <div className="text-[11px] text-muted-foreground">
          {props.emptyLabel ?? msg.assetEmpty}
        </div>
      ) : (
        <div className="grid gap-1">
          {assets.map((asset) => (
            <Button
              key={asset.hash}
              type="button"
              variant="outline"
              size="xs"
              data-testid={`asset-item-${asset.hash}`}
              className="w-full justify-between font-mono text-[11px]"
              onClick={() => {
                setCustomHash(asset.hash)
                if (propName.trim() !== '') {
                  props.onBindAsset?.({
                    op: 'bind',
                    name: propName.trim(),
                    binding: { $asset: asset.hash },
                    immediate: true
                  })
                }
              }}
            >
              <span className="truncate text-foreground">{asset.label ?? asset.hash}</span>
              <span className="text-muted-foreground">{asset.hash.slice(0, 8)}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
