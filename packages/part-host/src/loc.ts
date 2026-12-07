/**
 * Exact source location indexer (`@migaia/part-host`): Computes real repo-relative file paths,
 * 1-based `line`/`column` coordinates for TypeScript AST offsets, and JSON pointers + lines for
 * page JSON nodes, events, bindings, layers, and columns in strictly O(fileSize) time.
 */
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, relative, resolve } from 'node:path'

/** Exact source location attached to every addressable entity, graph node, and finding. */
export type ILocation = {
  /** Real file path relative to the workspace/repository root (or project root when standalone). */
  readonly file: string
  /** 1-based line number. */
  readonly line: number
  /** 1-based column number, when available. */
  readonly column?: number
  /** RFC 6901 JSON Pointer (e.g. `/root/children/0/on/click`) for JSON page metadata. */
  readonly pointer?: string
}

/** 1-based line and column coordinate within a source file. */
export type ILineCol = {
  readonly line: number
  readonly column: number
}

/** Cached workspace root lookup by starting directory to avoid repeated `fs.existsSync` walks. */
const repoRootCache = new Map<string, string>()

/**
 * Finds the nearest enclosing Git/workspace root directory containing `.git` or
 * `pnpm-workspace.yaml`.
 */
export function findWorkspaceRoot(startDir: string): string {
  const abs = resolve(startDir)
  const cached = repoRootCache.get(abs)
  if (cached !== undefined) return cached
  let cur = abs
  while (true) {
    if (existsSync(resolve(cur, 'pnpm-workspace.yaml')) || existsSync(resolve(cur, '.git'))) {
      repoRootCache.set(abs, cur)
      return cur
    }
    const parent = dirname(cur)
    if (parent === cur) {
      repoRootCache.set(abs, abs)
      return abs
    }
    cur = parent
  }
}

/**
 * Converts an absolute file path into a clean forward-slash path relative to the workspace root, or
 * to `fallbackRoot` when the file is outside any workspace. A file outside both (a plugin package
 * next to a hosted project's temp copy) is named by its package (`@acme/parts/src/x.tsx`), so no
 * answer carries a `../` path that spells the server's directory layout.
 */
export function toRepoRelativePath(absFile: string, fallbackRoot: string): string {
  const wsRoot = findWorkspaceRoot(fallbackRoot)
  const rel = relative(wsRoot, resolve(absFile)).replace(/\\/g, '/')
  if (!rel.startsWith('..')) return rel
  /** Path relative to the project. */
  const projectRel = relative(resolve(fallbackRoot), resolve(absFile)).replace(/\\/g, '/')
  if (!projectRel.startsWith('..')) return projectRel
  return packageRelativePath(resolve(absFile))
}

/**
 * Names `absFile` by the nearest enclosing package: its `package.json` name, then the path inside
 * the package; only the file name when no named package encloses it.
 */
function packageRelativePath(absFile: string): string {
  let cur = dirname(absFile)
  while (true) {
    /** Package name declared in `cur`, when `cur` holds a named package. */
    const name = packageName(cur)
    if (name !== undefined) return `${name}/${relative(cur, absFile).replace(/\\/g, '/')}`
    const parent = dirname(cur)
    if (parent === cur) return basename(absFile)
    cur = parent
  }
}

/** Name declared by `dir/package.json`, or undefined when there is none or it has no name. */
function packageName(dir: string): string | undefined {
  /** Manifest path in `dir`. */
  const manifest = resolve(dir, 'package.json')
  if (!existsSync(manifest)) return undefined
  /** Parsed manifest; a malformed one throws, as the plugin scan that reads it would. */
  const parsed = JSON.parse(readFileSync(manifest, 'utf8')) as { readonly name?: unknown }
  return typeof parsed.name === 'string' && parsed.name.length > 0 ? parsed.name : undefined
}

/** Builds an ascending array of 0-based byte/char offsets where each 1-based line starts. */
export function buildLineStarts(source: string): readonly number[] {
  /** Offset of line 1 is always 0. */
  const starts: number[] = [0]
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) starts.push(i + 1)
  }
  return starts
}

/** Resolves a 0-based character offset to 1-based `{ line, column }` in O(log lines). */
export function offsetToLineCol(starts: readonly number[], offset: number): ILineCol {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= offset) lo = mid
    else hi = mid - 1
  }
  return { line: lo + 1, column: offset - starts[lo] + 1 }
}

/** Escapes one RFC 6901 JSON Pointer segment (`~` -> `~0`, `/` -> `~1`). */
function escapePointerSegment(seg: string): string {
  return seg.replace(/~/g, '~0').replace(/\//g, '~1')
}

/** Minimal O(n) JSON scanner recording exact line/column for every JSON Pointer in a page file. */
class JsonPointerIndexer {
  /** Raw JSON text. */
  readonly #src: string
  /** Precomputed line start offsets. */
  readonly #starts: readonly number[]
  /** Current character cursor. */
  #pos = 0
  /** Output map from JSON Pointer (e.g. `/root/children/0`) -> `{ line, column }`. */
  readonly pointers = new Map<string, ILineCol>()

  /** Initializes scanner on `src`. */
  constructor(src: string) {
    this.#src = src
    this.#starts = buildLineStarts(src)
  }

  /** Parses the root JSON value and populates `pointers`. */
  index(): void {
    this.#skipWs()
    if (this.#pos < this.#src.length) this.#parseValue('')
  }

  /** Advances cursor past ASCII whitespace. */
  #skipWs(): void {
    while (this.#pos < this.#src.length) {
      const ch = this.#src.charCodeAt(this.#pos)
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13) this.#pos += 1
      else break
    }
  }

  /** Reads a JSON string literal and returns its unescaped value. */
  #readString(): string {
    const start = this.#pos
    this.#pos += 1
    while (this.#pos < this.#src.length) {
      const ch = this.#src.charCodeAt(this.#pos)
      if (ch === 92) {
        this.#pos += 2
      } else if (ch === 34) {
        this.#pos += 1
        try {
          return JSON.parse(this.#src.slice(start, this.#pos)) as string
        } catch {
          return this.#src.slice(start + 1, this.#pos - 1)
        }
      } else {
        this.#pos += 1
      }
    }
    return ''
  }

  /** Parses any JSON value at `pointer` and records its starting `{ line, column }`. */
  #parseValue(pointer: string): void {
    this.#skipWs()
    if (this.#pos >= this.#src.length) return
    this.pointers.set(pointer || '/', offsetToLineCol(this.#starts, this.#pos))
    const ch = this.#src.charCodeAt(this.#pos)
    if (ch === 123) {
      this.#parseObject(pointer)
    } else if (ch === 91) {
      this.#parseArray(pointer)
    } else if (ch === 34) {
      this.#readString()
    } else {
      while (this.#pos < this.#src.length) {
        const c = this.#src.charCodeAt(this.#pos)
        if (c === 44 || c === 125 || c === 93 || c === 32 || c === 9 || c === 10 || c === 13) {
          break
        }
        this.#pos += 1
      }
    }
  }

  /** Parses a JSON object and indexes every key's pointer. */
  #parseObject(pointer: string): void {
    this.#pos += 1
    this.#skipWs()
    if (this.#src.charCodeAt(this.#pos) === 125) {
      this.#pos += 1
      return
    }
    while (this.#pos < this.#src.length) {
      this.#skipWs()
      if (this.#src.charCodeAt(this.#pos) !== 34) break
      const keyStart = this.#pos
      const key = this.#readString()
      const childPtr = `${pointer}/${escapePointerSegment(key)}`
      this.pointers.set(childPtr, offsetToLineCol(this.#starts, keyStart))
      this.#skipWs()
      if (this.#src.charCodeAt(this.#pos) === 58) this.#pos += 1
      this.#parseValue(childPtr)
      // Preserve key-line coordinate so pointers land on `"key": ...` line.
      this.pointers.set(childPtr, offsetToLineCol(this.#starts, keyStart))
      this.#skipWs()
      const next = this.#src.charCodeAt(this.#pos)
      if (next === 44) {
        this.#pos += 1
      } else if (next === 125) {
        this.#pos += 1
        return
      } else {
        return
      }
    }
  }

  /** Parses a JSON array and indexes every element's pointer. */
  #parseArray(pointer: string): void {
    this.#pos += 1
    this.#skipWs()
    if (this.#src.charCodeAt(this.#pos) === 93) {
      this.#pos += 1
      return
    }
    let idx = 0
    while (this.#pos < this.#src.length) {
      this.#parseValue(`${pointer}/${idx}`)
      idx += 1
      this.#skipWs()
      const next = this.#src.charCodeAt(this.#pos)
      if (next === 44) {
        this.#pos += 1
      } else if (next === 93) {
        this.#pos += 1
        return
      } else {
        return
      }
    }
  }
}

/**
 * Indexes every RFC 6901 JSON Pointer in `jsonFile` to its 1-based `{ line, column }` in
 * O(fileSize).
 */
export function indexJsonFilePointers(jsonFile: string): ReadonlyMap<string, ILineCol> {
  const src = readFileSync(jsonFile, 'utf8')
  const indexer = new JsonPointerIndexer(src)
  indexer.index()
  return indexer.pointers
}
