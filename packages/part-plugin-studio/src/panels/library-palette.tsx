/**
 * Studio library-aware component palette component (`panels/library-palette.tsx`): Renders all 4
 * scope groups (`project`, `workspace`, `tenant`, `platform`), read-only badges for external
 * library parts, and upgrade diff banners.
 */
import type { ReactElement } from 'react'
import {
  PALETTE_SCOPES,
  type ILibraryUpgradeDiff,
  type IPaletteGroups,
  type IPaletteItem,
  type IPaletteScope
} from './palette.ts'

/** Props accepted by `StudioLibraryPalette`. */
export type IStudioLibraryPaletteProps = {
  readonly groups: IPaletteGroups
  readonly upgrades?: readonly ILibraryUpgradeDiff[]
}

/** Renders one palette item list entry without nesting callbacks inside the scope loop. */
function renderPaletteItem(item: IPaletteItem): ReactElement {
  return (
    <li
      key={item.id}
      data-palette-part={item.id}
      data-palette-readonly={item.readOnly ? 'true' : 'false'}
      data-open-in-library={item.openInLibrary ?? ''}
      draggable
    >
      {item.hasTitle && item.label ? (
        <span>{item.label}</span>
      ) : (
        <code className="font-mono">{item.localId}</code>
      )}
      {item.readOnly ? <span data-readonly-badge="true">Read-only</span> : null}
    </li>
  )
}

/** Renders one palette scope section (`project`, `workspace`, `tenant`, or `platform`). */
function renderPaletteSection(scope: IPaletteScope, items: readonly IPaletteItem[]): ReactElement {
  /** Rendered list elements built in one linear pass. */
  const listItems: ReactElement[] = []
  for (const item of items) listItems.push(renderPaletteItem(item))
  return (
    <section key={scope} data-palette-scope={scope}>
      <h3>{scope}</h3>
      <ul>{listItems}</ul>
    </section>
  )
}

/** Renders the 4-scope component palette and any available library upgrade diff notices. */
export function StudioLibraryPalette(props: IStudioLibraryPaletteProps): ReactElement {
  /** Rendered upgrade diff banners for libraries with pending changes. */
  const upgradeNodes: ReactElement[] = []
  for (const diff of props.upgrades ?? []) {
    if (!diff.changed) continue
    upgradeNodes.push(
      <div
        key={diff.libraryId}
        data-upgrade-library={diff.libraryId}
        data-upgrade-from={diff.currentRev}
        data-upgrade-to={diff.nextRev}
        data-upgrade-added={diff.addedParts.join(',')}
      >
        {`Upgrade ${diff.libraryId}: ${diff.currentRev} -> ${diff.nextRev}`}
      </div>
    )
  }

  /** Rendered palette sections for the 4 compile-time fixed scopes. */
  const sections: ReactElement[] = []
  for (const scope of PALETTE_SCOPES) {
    sections.push(renderPaletteSection(scope, props.groups[scope]))
  }

  return (
    <aside data-studio-palette="true">
      {upgradeNodes}
      {sections}
    </aside>
  )
}
