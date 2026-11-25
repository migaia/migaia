/** Stable texts of `partom import`: report reasons and fixed text of generated files. */

/**
 * Reasons of uncertain items in the import report. Contract text: tooling and tests match them to
 * tell the kinds of manual follow-up apart.
 */
export const ImportReason = {
  /** A `$ref` points outside the document; it was not followed and became `{}` (any value). */
  externalRef: 'external-ref',
  /** A `$ref` points at a missing target or at a prototype member name. */
  missingRef: 'missing-ref',
  /** A `$ref` chain refers back to itself. */
  cyclicRef: 'cyclic-ref',
  /** A model's key was guessed from a field name ending in `Id` or `_id`. */
  keyGuessed: 'key-guessed',
  /** A schema object has no key candidate and was not turned into a model. */
  keyMissing: 'key-missing',
  /** Two names normalised to the same value; the later one got a numeric suffix. */
  nameCollision: 'name-collision',
  /** A generated file path would leave the output directory; the file was not written. */
  pathOutside: 'path-outside'
} as const

/** One import report reason. */
export type ImportReason = (typeof ImportReason)[keyof typeof ImportReason]

/** Fixed text written into generated files. */
export const GeneratedText = {
  /** Descriptor kind of a generated model description (the catalog's built-in `model` kind). */
  modelKind: 'model',
  /** Tag used for operations without tags; also names their interface table. */
  defaultTag: 'default'
} as const
