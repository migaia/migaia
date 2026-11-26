/**
 * Project asset picker for the Data panel: lets the user select or enter an uploaded asset hash
 * and bind `{ $asset: '<hash>' }` onto a prop of the currently selected node.
 */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'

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
  readonly onBindAsset?: (detail: {
    readonly op: 'bind'
    readonly name: string
    readonly binding: { readonly $asset: string }
    readonly immediate: true
  }) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'AssetPicker',
  props: {
    assets: 'array',
    emptyLabel: 'string',
    applyLabel: 'string',
    propPlaceholder: 'string'
  },
  events: ['bindAsset'],
  eventPayloads: { bindAsset: 'studio-action' }
})

/** Renders project assets and binds `{ $asset: '<hash>' }` onto the chosen prop name. */
export function AssetPicker(props: IAssetPickerProps) {
  const [propName, setPropName] = useState('src')
  const [customHash, setCustomHash] = useState('')
  const assets = props.assets ?? []

  return (
    <div {...(props.attrs as object)} style={props.style} className="grid gap-2" data-testid="asset-picker">
      <div className="flex items-center gap-1.5">
        <Input
          className="h-7 text-xs"
          data-testid="asset-prop-input"
          value={propName}
          placeholder={props.propPlaceholder ?? 'prop name (e.g. src)'}
          onChange={(e) => setPropName(e.target.value)}
        />
        <Input
          className="h-7 font-mono text-xs"
          data-testid="asset-hash-input"
          value={customHash}
          placeholder="sha256..."
          onChange={(e) => setCustomHash(e.target.value)}
        />
        <Button
          type="button"
          size="xs"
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
          {props.applyLabel ?? 'Bind to prop'}
        </Button>
      </div>
      {assets.length === 0 ? (
        <div className="text-[11px] text-muted-foreground">{props.emptyLabel ?? 'No project assets'}</div>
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
