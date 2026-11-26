/**
 * Generation-time layout region and slot validator (`layers/layout.ts`): Validates that layout
 * region nodes (`layout:region` / `region`) use declared region identifiers, are placed inside
 * compatible layout slots, and do not duplicate regions within one layout container.
 */
import type { IPage, IPageNode, IPartSlotOverride } from '@migaia/part-host'
import type { ILayerEmitter, INodeEmitState, IPageEmitCtx } from '@migaia/part-host/emit'
import { createDomError, DomErrorCode } from '../error-code.ts'
import { domErrorText } from '../text.ts'

/** Canonical workspace layout region identifiers (fixed compile-time 5-entry set). */
export const LAYOUT_REGION_SLOTS: ReadonlySet<string> = new Set([
  'header',
  'sidebar',
  'main',
  'aside',
  'footer'
])

/** Part ids recognized as layout region nodes. */
const REGION_PARTS: ReadonlySet<string> = new Set(['layout:region', 'region'])

/** Part ids recognized as layout shell containers. */
const LAYOUT_CONTAINER_PARTS: ReadonlySet<string> = new Set(['layout:shell-grid', 'shell-grid'])

/** True when `partId` identifies a layout region part. */
function isRegionPart(partId: string): boolean {
  return REGION_PARTS.has(partId)
}

/** True when `partId` identifies a layout container part. */
function isLayoutContainerPart(partId: string): boolean {
  return LAYOUT_CONTAINER_PARTS.has(partId)
}

/** Extracts a string `regionId` prop from a page node or slot override, if declared. */
function readRegionId(node: IPageNode | IPartSlotOverride): string | undefined {
  /** Raw `regionId` prop value. */
  const raw = node.props?.regionId
  return typeof raw === 'string' ? raw : undefined
}

/**
 * Validates all layout region children and named slot placements under one layout container node.
 * Throws `DomErrorCode.LAYOUT_REGION_SLOT_INVALID` when a region uses an unknown id, sits in a
 * mismatched or undeclared slot, or duplicates another region in the same layout container.
 */
export function validateLayoutContainer(
  container: IPageNode,
  allowedSlots?: ReadonlySet<string>
): void {
  /** Set of allowed slots for this layout container (defaults to canonical workspace regions). */
  const validSlots = allowedSlots ?? LAYOUT_REGION_SLOTS
  /** Tracks region ids already placed directly inside `container` for O(1) duplicate detection. */
  const seenRegions = new Set<string>()

  for (const [slotName, slotNode] of Object.entries(container.slots ?? {})) {
    if (!validSlots.has(slotName)) {
      throw createDomError(
        DomErrorCode.LAYOUT_REGION_SLOT_INVALID,
        domErrorText.layoutRegionSlotInvalid(
          container.id,
          `unknown layout slot "${slotName}" on "${container.id}"`
        ),
        undefined,
        { nodeId: container.id, slot: slotName }
      )
    }
    if (isRegionPart(slotNode.part)) {
      /** Region id declared on the slotted region node. */
      const regionId = readRegionId(slotNode)
      if (regionId !== undefined && !validSlots.has(regionId)) {
        throw createDomError(
          DomErrorCode.LAYOUT_REGION_SLOT_INVALID,
          domErrorText.layoutRegionSlotInvalid(
            container.id,
            `unknown regionId "${regionId}" in slot "${slotName}"`
          ),
          undefined,
          { nodeId: container.id, slot: slotName, regionId }
        )
      }
      if (regionId !== undefined && regionId !== slotName) {
        throw createDomError(
          DomErrorCode.LAYOUT_REGION_SLOT_INVALID,
          domErrorText.layoutRegionSlotInvalid(
            container.id,
            `region "${regionId}" cannot be placed in slot "${slotName}"`
          ),
          undefined,
          { nodeId: container.id, slot: slotName, regionId }
        )
      }
      /** Effective region identity claimed by this slot. */
      const effectiveRegion = regionId ?? slotName
      if (seenRegions.has(effectiveRegion)) {
        throw createDomError(
          DomErrorCode.LAYOUT_REGION_SLOT_INVALID,
          domErrorText.layoutRegionSlotInvalid(
            container.id,
            `duplicate layout region "${effectiveRegion}"`
          ),
          undefined,
          { nodeId: container.id, regionId: effectiveRegion }
        )
      }
      seenRegions.add(effectiveRegion)
    }
  }

  for (const child of container.children ?? []) {
    if (!isRegionPart(child.part)) continue
    /** Declared region id on the child region node. */
    const regionId = readRegionId(child)
    if (regionId === undefined || !validSlots.has(regionId)) {
      throw createDomError(
        DomErrorCode.LAYOUT_REGION_SLOT_INVALID,
        domErrorText.layoutRegionSlotInvalid(
          child.id,
          `unknown regionId "${String(regionId ?? '')}"`
        ),
        undefined,
        { nodeId: child.id, regionId }
      )
    }
    if (child.slot !== undefined && child.slot !== regionId) {
      throw createDomError(
        DomErrorCode.LAYOUT_REGION_SLOT_INVALID,
        domErrorText.layoutRegionSlotInvalid(
          child.id,
          `region "${regionId}" placed in incompatible slot "${child.slot}"`
        ),
        undefined,
        { nodeId: child.id, slot: child.slot, regionId }
      )
    }
    if (seenRegions.has(regionId)) {
      throw createDomError(
        DomErrorCode.LAYOUT_REGION_SLOT_INVALID,
        domErrorText.layoutRegionSlotInvalid(child.id, `duplicate layout region "${regionId}"`),
        undefined,
        { nodeId: child.id, regionId }
      )
    }
    seenRegions.add(regionId)
  }
}

/** Recursively walks a page node subtree validating layout containers and region slot placements. */
function walkLayoutTree(
  node: IPageNode,
  insideLayout: boolean,
  allowedSlotsByPart?: ReadonlyMap<string, ReadonlySet<string>>
): void {
  /**
   * True when `node` is a layout container (built-in shell-grid or declared in
   * `allowedSlotsByPart`).
   */
  const isContainer =
    isLayoutContainerPart(node.part) || allowedSlotsByPart?.has(node.part) === true
  if (isRegionPart(node.part) && !insideLayout) {
    throw createDomError(
      DomErrorCode.LAYOUT_REGION_SLOT_INVALID,
      domErrorText.layoutRegionSlotInvalid(
        node.id,
        'layout region must be placed inside a layout container'
      ),
      undefined,
      { nodeId: node.id }
    )
  }
  if (isContainer) {
    validateLayoutContainer(node, allowedSlotsByPart?.get(node.part))
  }
  for (const slotNode of Object.values(node.slots ?? {})) {
    if ('id' in slotNode && typeof slotNode.id === 'string') {
      walkLayoutTree(slotNode, isContainer, allowedSlotsByPart)
    }
  }
  for (const child of node.children ?? []) {
    walkLayoutTree(child, isContainer, allowedSlotsByPart)
  }
}

/** Validates all layout containers and region slots across `page.root` in O(N) nodes. */
export function validatePageLayoutRegions(
  page: IPage,
  allowedSlotsByPart?: ReadonlyMap<string, ReadonlySet<string>>
): void {
  walkLayoutTree(page.root, false, allowedSlotsByPart)
}

/** Generation-time `ILayerEmitter` validating layout container slots and region placement. */
export const layoutLayerEmitter: ILayerEmitter = {
  name: 'dom-layout',
  emit(_ctx: IPageEmitCtx, _state: INodeEmitState, node: IPageNode): void {
    if (isLayoutContainerPart(node.part)) {
      validateLayoutContainer(node)
    }
  }
}
