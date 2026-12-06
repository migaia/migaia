/**
 * Real library artifact builder (`part-library-v1`) for library projects (projects without `pages/`
 * and internal library packages).
 *
 * Scans the materialized project tree, compiles every project TypeScript/TSX unit module into
 * standalone ESM JavaScript with rewritten `.js` relative specifiers, and packs a versioned
 * `library-manifest.json` plus all compiled files so downstream projects can reference library
 * units by version.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { scanProject } from '@migaia/part-host'

/** One compiled file stored inside a `part-library-v1` artifact manifest. */
export type ILibraryArtifactFile = {
  readonly path: string
  readonly contentType: string
  readonly bytesBase64: string
}

/** One exported unit entry recorded in `library-manifest.json`. */
export type ILibraryUnitEntry = {
  readonly id: string
  readonly kind: string
  readonly sourcePath: string
  readonly compiledPath: string
}

/** Complete `part-library-v1` artifact payload. */
export type ILibraryArtifactManifest = {
  readonly kind: 'part-library-v1'
  readonly name: string
  readonly version: string
  readonly rev: number
  readonly units: readonly ILibraryUnitEntry[]
  readonly files: readonly ILibraryArtifactFile[]
}

/** Source directories scanned for compilable `.ts`/`.tsx` library modules. */
const SKIP_DIRS = new Set(['node_modules', 'dist', '.generated', 'generated', '.git', 'test'])

/** Rewrites relative `.ts`/`.tsx` import/export specifiers to `.js` in compiled ESM output. */
function rewriteRelativeTsImports(code: string): string {
  return code.replace(/((?:from|import)\s*['"])(\.[^'"]+)\.(?:ts|tsx)(['"])/g, '$1$2.js$3')
}

/** Collects all `.ts`, `.tsx`, and `.json` source files under `workDir` iteratively. */
function collectLibrarySourceFiles(workDir: string): string[] {
  const out: string[] = []
  const stack: string[] = [workDir]
  while (stack.length > 0) {
    const dir = stack.pop()
    if (dir === undefined || !existsSync(dir)) continue
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
        continue
      }
      if (!entry.isFile()) continue
      const ext = extname(entry.name).toLowerCase()
      if (ext === '.ts' || ext === '.tsx' || ext === '.json' || ext === '.css') {
        out.push(full)
      }
    }
  }
  return out
}

/** Reads library `name` and `version` from `package.json` / `part.project.json` in `workDir`. */
function readLibraryIdentity(
  workDir: string,
  rev: number
): { readonly name: string; readonly version: string } {
  let name = ''
  let version = ''
  const pkgPath = join(workDir, 'package.json')
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
        readonly name?: unknown
        readonly version?: unknown
      }
      if (typeof pkg.name === 'string' && pkg.name.trim() !== '') name = pkg.name.trim()
      if (typeof pkg.version === 'string' && pkg.version.trim() !== '') {
        version = pkg.version.trim()
      }
    } catch {
      /* Ignore malformed package.json; fall back to project manifest. */
    }
  }
  const projPath = join(workDir, 'part.project.json')
  if (existsSync(projPath)) {
    try {
      const proj = JSON.parse(readFileSync(projPath, 'utf8')) as {
        readonly org?: unknown
        readonly project?: unknown
        readonly name?: unknown
        readonly version?: unknown
      }
      if (name === '') {
        const org = typeof proj.org === 'string' ? proj.org.trim() : ''
        const project = typeof proj.project === 'string' ? proj.project.trim() : ''
        if (org !== '' && project !== '') name = `@${org}/${project}`
        else if (typeof proj.name === 'string' && proj.name.trim() !== '') name = proj.name.trim()
      }
      if (version === '' && typeof proj.version === 'string' && proj.version.trim() !== '') {
        version = proj.version.trim()
      }
    } catch {
      /* Ignore malformed project manifest. */
    }
  }
  return {
    name: name || 'part-library',
    version: version || `0.0.0-rev.${rev}`
  }
}

/** Compiles one TypeScript/TSX source file into ESM JavaScript using `Bun.Transpiler`. */
function compileTsModule(source: string, isTsx: boolean): string {
  const transpiler = new Bun.Transpiler({
    loader: isTsx ? 'tsx' : 'ts',
    target: 'browser',
    tsconfig: {
      compilerOptions: {
        jsx: 'react-jsx'
      }
    }
  })
  return rewriteRelativeTsImports(transpiler.transformSync(source))
}

/**
 * Compiles all units and source modules of a library project in `workDir` into a versioned
 * `part-library-v1` artifact manifest with compiled ESM JavaScript files.
 */
export async function buildLibraryArtifact(
  workDir: string,
  rev: number
): Promise<ILibraryArtifactManifest> {
  const identity = readLibraryIdentity(workDir, rev)
  const units: ILibraryUnitEntry[] = []
  try {
    const project = await scanProject(workDir)
    for (const unit of project.units.values()) {
      if (unit.origin !== 'project') continue
      const relSource = relative(workDir, unit.path).replaceAll('\\', '/')
      const compiledPath = `dist/${relSource.replace(/\.(?:ts|tsx)$/, '.js')}`
      units.push({
        id: unit.id,
        kind: unit.kind,
        sourcePath: relSource,
        compiledPath
      })
    }
  } catch {
    /* Non-part library packages (e.g. preset collections) still compile their source modules. */
  }

  const files: ILibraryArtifactFile[] = []
  const sourceFiles = collectLibrarySourceFiles(workDir)
  for (const absPath of sourceFiles) {
    const relPath = relative(workDir, absPath).replaceAll('\\', '/')
    if (relPath === 'package.json' || relPath === 'part.project.json') continue
    const ext = extname(relPath).toLowerCase()
    if (ext === '.ts' || ext === '.tsx') {
      const raw = readFileSync(absPath, 'utf8')
      const compiled = compileTsModule(raw, ext === '.tsx')
      const outPath = `dist/${relPath.replace(/\.(?:ts|tsx)$/, '.js')}`
      files.push({
        path: outPath,
        contentType: 'application/javascript; charset=utf-8',
        bytesBase64: Buffer.from(compiled, 'utf8').toString('base64')
      })
    } else if (ext === '.css') {
      const raw = readFileSync(absPath)
      files.push({
        path: `dist/${relPath}`,
        contentType: 'text/css; charset=utf-8',
        bytesBase64: Buffer.from(raw).toString('base64')
      })
    } else if (ext === '.json') {
      const raw = readFileSync(absPath)
      files.push({
        path: `dist/${relPath}`,
        contentType: 'application/json; charset=utf-8',
        bytesBase64: Buffer.from(raw).toString('base64')
      })
    }
  }

  const manifestDoc = {
    kind: 'part-library-v1' as const,
    name: identity.name,
    version: identity.version,
    rev,
    units
  }
  files.unshift({
    path: 'library-manifest.json',
    contentType: 'application/json; charset=utf-8',
    bytesBase64: Buffer.from(`${JSON.stringify(manifestDoc, null, 2)}\n`, 'utf8').toString('base64')
  })

  return {
    ...manifestDoc,
    files
  }
}
