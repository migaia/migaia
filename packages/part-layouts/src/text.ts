/**
 * Fixed text of the layout parts. Region labels and other UI text come from metadata (`$t`); these
 * are the defaults a part shows when the metadata gives none.
 */
export const layoutText = {
  /**
   * Default verb of a movable region's move handle; the handle's accessible name is this verb
   * followed by the region label. Metadata overrides it with the `moveLabel` prop.
   */
  move: 'Move',
  /** Glyph drawn on the move handle; hidden from assistive technology. */
  moveGlyph: '⠿'
} as const
