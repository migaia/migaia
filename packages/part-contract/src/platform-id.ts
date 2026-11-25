/** Identifier grammar of tenants, workspaces, projects and online material names. */

/**
 * JSON Schema `pattern` of platform ids: a lowercase letter, then up to 62 lowercase letters,
 * digits or hyphens. Command schemas use it for every tenant, workspace and project id field.
 */
export const PLATFORM_ID_PATTERN = '^[a-z][a-z0-9-]{0,62}$'

/** Compiled platform id grammar. */
const PLATFORM_ID = new RegExp(PLATFORM_ID_PATTERN, 'u')

/** True when the text is a platform id; accepts exactly the set of `PLATFORM_ID_PATTERN`. */
export function isPlatformId(text: string): boolean {
  return PLATFORM_ID.test(text)
}

/**
 * Online material id grammar: scope prefix `t-`, `w-` or `p-`, a platform id, `.`, a material name
 * with the same grammar, `@` and the major.
 */
const SCOPED_MATERIAL_ID = /^[twp]-[a-z][a-z0-9-]{0,62}\.[a-z][a-z0-9-]{0,62}@\d+$/u

/** True for an online material id such as `t-acme.hero@1`. */
export function isScopedMaterialId(id: string): boolean {
  return SCOPED_MATERIAL_ID.test(id)
}
