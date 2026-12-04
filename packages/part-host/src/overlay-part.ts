/**
 * Overlay rule shared by the generator and the editor canvas (`@migaia/part-host`). Browser-safe:
 * no Node.js imports.
 */

/** Part config fields the overlay rule reads. */
type IOverlayConfigView = {
  readonly props?: Readonly<Record<string, unknown>>
  readonly events?: readonly string[]
}

/**
 * True when a part is an overlay the editor can preview open: it declares an `open` prop, which the
 * preview forces to true, and an `openChange` event, through which the overlay asks to close. Its
 * trigger and content are separate parts, so slots play no part in the rule. Disclosure parts that
 * declare the same pair, such as a collapsible or a toast, match too, which lets the editor force
 * their hidden content open for editing.
 */
export function isOverlayPart(config: unknown): boolean {
  /** Config fields read here. */
  const view = config as IOverlayConfigView | undefined
  return view?.props?.open !== undefined && (view.events ?? []).includes('openChange')
}
