/**
 * Tailwind CSS v4 + shadcn theme wiring for `@migaia/part-host/vite` (`vite/tailwind.ts`):
 * Automatically supplies `@tailwindcss/vite` plugins when not already registered and injects
 * `@migaia/part-plugin-shadcn/theme.css` into generated `app.tsx` entries for projects that enable
 * the `shadcn` plugin.
 */
import tailwindcss from '@tailwindcss/vite'
import type { IProject } from '../scan.ts'

/** Canonical theme stylesheet specifier shipped by `@migaia/part-plugin-shadcn`. */
export const SHADCN_THEME_CSS_ID = '@migaia/part-plugin-shadcn/theme.css'

/** Minimal shape of Vite's user config inspected in `partCodegen().config`. */
type IViteUserConfigLike = {
  readonly plugins?: readonly unknown[]
}

/** Recursively checks whether a Vite plugin list already contains `@tailwindcss/vite`. */
function hasTailwindPlugin(plugins: readonly unknown[] | undefined): boolean {
  if (!Array.isArray(plugins)) return false
  /** Iterative stack avoiding deep recursion over nested plugin arrays. */
  const stack: unknown[] = [...plugins]
  while (stack.length > 0) {
    const item = stack.pop()
    if (Array.isArray(item)) {
      for (const nested of item) stack.push(nested)
      continue
    }
    if (
      item !== null &&
      typeof item === 'object' &&
      'name' in item &&
      typeof (item as { readonly name: unknown }).name === 'string' &&
      (item as { readonly name: string }).name.startsWith('@tailwindcss/vite')
    ) {
      return true
    }
  }
  return false
}

/** Returns true when `project` enables the `shadcn` plugin by name or relative plugin path. */
export function projectUsesShadcn(project: IProject | undefined): boolean {
  if (project === undefined) return false
  for (const ref of project.config.plugins ?? []) {
    if (ref === 'shadcn' || ref.endsWith('/shadcn') || ref.endsWith('/part-plugin-shadcn')) {
      return true
    }
  }
  return false
}

/** Returns `@tailwindcss/vite` plugin instances for direct composition in Vite configs. */
export function partTailwind(): readonly unknown[] {
  return tailwindcss()
}

/**
 * Builds the `config()` return value that attaches `@tailwindcss/vite` to Vite when not already
 * registered by the caller.
 */
export function buildTailwindViteConfig(
  userConfig: unknown
): { readonly plugins: readonly unknown[] } | undefined {
  /** Narrowed user config view. */
  const cfg =
    userConfig !== null && typeof userConfig === 'object'
      ? (userConfig as IViteUserConfigLike)
      : undefined
  if (hasTailwindPlugin(cfg?.plugins)) return undefined
  return { plugins: tailwindcss() }
}

/**
 * Prepends `import '@migaia/part-plugin-shadcn/theme.css'` to generated `app.tsx` source when not
 * already present.
 */
export function injectShadcnThemeImport(code: string): string {
  if (code.includes(SHADCN_THEME_CSS_ID)) return code
  return `import '${SHADCN_THEME_CSS_ID}'\n${code}`
}
