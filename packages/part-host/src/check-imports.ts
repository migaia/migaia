/**
 * Framework dependency-boundary checker (`@migaia/part-host`): Enforces that framework source files
 * import only allowed runtime packages (`react`, `react-dom`, `oxc-parser`, `@migaia/part-runtime`,
 * `@migaia/part-host`, `node:*`, plus type-only `vite`), and never import concrete plugin
 * implementations.
 */
import { dirname, relative, resolve } from 'node:path'
import type { IFinding } from './check.ts'
import { HostErrorCode } from './error-code.ts'
import { resolveProjectAlias, type IProjectAliases } from './project-aliases.ts'
import { isRuntimeImportDeclaration } from './static-read.ts'
import { hostErrorText } from './text.ts'

/** External bare package names permitted inside framework source directories. */
const ALLOWED_PACKAGES = new Set([
  'react',
  'react-dom',
  'oxc-parser',
  '@migaia/part-runtime',
  '@migaia/part-runtime/shell',
  '@migaia/part-host',
  '@migaia/part-host/emit',
  '@migaia/utils'
])

/** Framework files allowed to have type-only `import type` declarations from `'vite'`. */
const VITE_TYPE_ALLOWED_FILES = new Set(['framework/vite-plugin.ts', 'framework/vite-spa.ts'])

/** True when a bare package specifier is permitted by the framework boundary rule. */
function isAllowedBarePackage(specifier: string, relFile: string, isTypeOnly: boolean): boolean {
  if (specifier.startsWith('node:')) return true
  if (ALLOWED_PACKAGES.has(specifier) || specifier.startsWith('react-dom/')) return true
  if (specifier === 'vite' && isTypeOnly && VITE_TYPE_ALLOWED_FILES.has(relFile)) return true
  return false
}

/** Validates one import/export specifier inside a `framework/` source file. */
function checkSpecifier(
  file: string,
  relFile: string,
  baseDir: string,
  specifier: string,
  isTypeOnly: boolean,
  aliases: IProjectAliases | undefined,
  findings: IFinding[]
): void {
  /** File a tsconfig path alias maps the specifier to. */
  const aliased = resolveProjectAlias(aliases, specifier)
  if (aliased !== undefined || specifier.startsWith('.') || specifier.startsWith('/')) {
    /** Target path normalized relative to the workspace root. */
    const targetRel = relative(baseDir, aliased ?? resolve(dirname(file), specifier))
    if (!targetRel.startsWith('framework/') && targetRel !== 'framework') {
      findings.push({
        level: 'error',
        path: relFile,
        message: `[${HostErrorCode.FRAMEWORK_IMPORT_FORBIDDEN}] ${hostErrorText.frameworkImportForbidden(specifier)}`
      })
    }
    return
  }
  if (!isAllowedBarePackage(specifier, relFile, isTypeOnly)) {
    findings.push({
      level: 'error',
      path: relFile,
      message: `[${HostErrorCode.FRAMEWORK_IMPORT_FORBIDDEN}] ${hostErrorText.frameworkImportForbidden(specifier)}`
    })
  }
}

/** Walks AST nodes inside a `framework/` file to catch dynamic `import('...')` specifiers. */
function walkDynamicImports(
  node: any,
  file: string,
  relFile: string,
  baseDir: string,
  aliases: IProjectAliases | undefined,
  findings: IFinding[]
): void {
  if (node === null || typeof node !== 'object') return
  if (
    node.type === 'ImportExpression' &&
    node.source?.type === 'Literal' &&
    typeof node.source.value === 'string'
  ) {
    checkSpecifier(file, relFile, baseDir, node.source.value, false, aliases, findings)
    return
  }
  for (const [k, value] of Object.entries(node)) {
    if (k === 'start' || k === 'end' || k === 'loc' || k === 'type') continue
    if (Array.isArray(value)) {
      for (const item of value) walkDynamicImports(item, file, relFile, baseDir, aliases, findings)
    } else if (value && typeof value === 'object') {
      walkDynamicImports(value, file, relFile, baseDir, aliases, findings)
    }
  }
}

/**
 * Checks all static imports, re-exports, and literal dynamic imports of one `framework/` file
 * against the framework dependency boundary rule. Specifiers a tsconfig path alias (`aliases`) maps
 * to a file are judged by that file, like relative ones.
 */
export function checkFrameworkImports(
  file: string,
  relFile: string,
  program: any,
  baseDir: string,
  findings: IFinding[],
  aliases?: IProjectAliases
): void {
  if (!relFile.startsWith('framework/')) return
  for (const stmt of program.body ?? []) {
    if (stmt.type === 'ImportDeclaration' && typeof stmt.source?.value === 'string') {
      /** True when the entire import declaration is erased at runtime (`import type`). */
      const isTypeOnly = !isRuntimeImportDeclaration(stmt)
      checkSpecifier(file, relFile, baseDir, stmt.source.value, isTypeOnly, aliases, findings)
    } else if (
      (stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportAllDeclaration') &&
      typeof stmt.source?.value === 'string'
    ) {
      /** True when the re-export declaration is type-only (`export type ... from`). */
      const isTypeOnly = stmt.exportKind === 'type'
      checkSpecifier(file, relFile, baseDir, stmt.source.value, isTypeOnly, aliases, findings)
    }
  }
  walkDynamicImports(program, file, relFile, baseDir, aliases, findings)
}
