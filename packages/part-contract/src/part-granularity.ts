/** Part granularity limits checked by the `part.props-size` rule. */

/**
 * Most top-level `args.properties` keys a part may declare. A part with more is reported by
 * `part.props-size`; large configuration surfaces belong in fragments composed of smaller parts.
 */
export const PART_PROPS_LIMIT = 24
