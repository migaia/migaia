/**
 * Measured marks the canvas draws over the preview frame: the hovered and selected node boxes with
 * their part labels, the insert handle under the selection, the drop target and the snap guides.
 * The overlay controller leaves out the selection box of the page root.
 */
import { humanPartName } from './human-labels.ts'
import { lookupPart, type IPartLookup } from './tree.ts'
import type { ICanvasOverlayApi, IOverlayBox } from './types.ts'

/** Props accepted by `OverlayBox`. */
type IOverlayBoxProps = {
  readonly box: IOverlayBox
  readonly label: string
  readonly frameClass: string
  readonly tagClass: string
  readonly highlightKind?: 'hover' | 'select'
}

/** Renders one positioned canvas overlay box (`hover`, `select`, or `dropHint`) with a top tag. */
function OverlayBox(props: IOverlayBoxProps) {
  return (
    <div
      data-highlight={props.highlightKind}
      className={`pointer-events-none absolute rounded-sm ${props.frameClass}`}
      style={props.box}
    >
      <span
        className={`absolute -top-5 left-0 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] text-white shadow ${props.tagClass}`}
      >
        {props.label}
      </span>
    </div>
  )
}

/** Tag of a highlighted node: its part's name in the UI language, then its id. */
function highlightLabel(
  highlight: { readonly part: string; readonly id: string },
  lookup: IPartLookup,
  locale: 'en' | 'zh'
): string {
  /** Config of the node's part, for its localized title. */
  const config = lookupPart(lookup, highlight.part)?.config as Parameters<typeof humanPartName>[3]
  return `${humanPartName(highlight.part, undefined, locale, config)} · ${highlight.id}`
}

/** Props accepted by `CanvasHighlights`. */
type ICanvasHighlightsProps = {
  readonly overlay: ICanvasOverlayApi | undefined
  readonly lookup: IPartLookup
  readonly locale: 'en' | 'zh'
}

/** Draws the hover, selection, drop and guide marks the overlay controller measured. */
export function CanvasHighlights(props: ICanvasHighlightsProps) {
  /** Measured hover and selection boxes. */
  const { hovered, selected } = props.overlay?.highlights ?? {}
  /** Drop target under a dragged part. */
  const dropHint = props.overlay?.dropHint
  return (
    <>
      {hovered ? (
        <OverlayBox
          highlightKind="hover"
          box={hovered.box}
          label={highlightLabel(hovered, props.lookup, props.locale)}
          frameClass="z-20 border border-dashed border-primary/70 bg-primary/5"
          tagClass="bg-card text-foreground border border-border"
        />
      ) : null}
      {selected ? (
        <>
          <OverlayBox
            highlightKind="select"
            box={selected.box}
            label={highlightLabel(selected, props.lookup, props.locale)}
            frameClass="z-20 border-[1.5px] border-primary bg-primary/5"
            tagClass="bg-primary text-primary-foreground"
          />
          <div
            data-testid="canvas-insert-handle"
            style={{
              left: selected.box.left + selected.box.width / 2 - 10,
              top: selected.box.top + selected.box.height - 10
            }}
            className="pointer-events-none absolute z-30 flex size-5 items-center justify-center rounded-full border border-primary bg-background font-mono text-[11px] font-bold text-primary shadow-sm"
          >
            +
          </div>
        </>
      ) : null}
      {dropHint ? (
        <OverlayBox
          box={dropHint.box}
          label={dropHint.label}
          frameClass="z-30 border-2 border-dashed border-primary bg-primary/10"
          tagClass="bg-primary text-primary-foreground"
        />
      ) : null}
      {(props.overlay?.guides ?? []).map((guide, index) => (
        <div
          key={`g-${guide.axis}-${index}`}
          className={
            guide.axis === 'x'
              ? 'pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-primary/70'
              : 'pointer-events-none absolute right-0 left-0 z-30 h-px bg-primary/70'
          }
          style={guide.axis === 'x' ? { left: guide.at } : { top: guide.at }}
        />
      ))}
    </>
  )
}
