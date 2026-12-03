/** Shared dev-server HTTP and node-code snippet utilities (`@migaia/part-host/vite`). */
import { childNodesOf } from '../page-tree.ts'
import type { IUnit } from '../scan-types.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * `vscode://file/<abs path>` link to a source file, with `:<line>` when a line is given. The one
 * builder of editor source links: `/__part/open` and the state's unit `sourceUrl` both use it.
 */
export function vscodeFileUrl(file: string, line?: number): string {
  return line === undefined ? `vscode://file${file}` : `vscode://file${file}:${line}`
}

/** Source link of a unit: its file, at the line of its `run` function when it declares one. */
export function unitSourceUrl(unit: IUnit): string {
  /** Name of the unit's run function, if any. */
  const run = (unit.config as { readonly run?: unknown }).run
  return vscodeFileUrl(
    unit.file,
    typeof run === 'string' ? unit.exportLocs?.get(run)?.line : undefined
  )
}

/** Finds a node (including column template and slot subtrees) by id in a page tree. */
export function findNode(node: any, id: string): unknown {
  if (node.id === id) return node
  if (Array.isArray(node.props?.columns)) {
    for (const col of node.props.columns) {
      if (col?.template) {
        /** Matching node inside column template subtree. */
        const found = findNode(col.template, id)
        if (found) return found
      }
    }
  }
  for (const child of childNodesOf(node)) {
    /** Matching node inside a child or slotted subtree. */
    const found = findNode(child, id)
    if (found) return found
  }
  return undefined
}

/** Reads an incoming HTTP request body as UTF-8 text. */
export async function readRequestBody(req: IncomingMessage): Promise<string> {
  /** Collected UTF-8 body chunks. */
  const chunks: Buffer[] = []
  for await (const chunk of req)
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer))
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Drains and discards an uploaded request body while counting exact byte length. A client abort is
 * a state, not an error: it resolves with `aborted: true` and the bytes received so far.
 */
export async function consumeUploadBody(
  req: IncomingMessage
): Promise<{ readonly bytes: number; readonly aborted: boolean }> {
  /** Total uploaded bytes received so far. */
  let bytes = 0
  try {
    for await (const chunk of req) {
      bytes += typeof chunk === 'string' ? Buffer.byteLength(chunk) : (chunk as Buffer).byteLength
    }
  } catch (error) {
    if (req.destroyed) return { bytes, aborted: true }
    throw error
  }
  return { bytes, aborted: false }
}

/** Sends a JSON response with HTTP status code. */
export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}

/** Extracts the generated TSX snippet for a node or column template from a generated page file. */
export function extractNodeSnippet(generated: string, nodeId: string): string {
  /** Start offset of a regular node comment header. */
  const nodeStart = generated.indexOf(`/** node "${nodeId}"`)
  /** Start offset of a column template comment header. */
  const tplStart = nodeStart >= 0 ? -1 : generated.indexOf(`/** template "${nodeId}"`)
  if (nodeStart >= 0) {
    /** End of the memoized node component definition. */
    const end = generated.indexOf('\n})', nodeStart)
    /** Fallback end offset for unmemoized node functions. */
    const endFn = end >= 0 ? end + 3 : generated.indexOf('\n\n', nodeStart)
    /** Start of hoisted constants preceding the node comment. */
    const hoistedStart = generated.lastIndexOf('\n\n', nodeStart)
    return generated.slice(hoistedStart + 2, endFn > 0 ? endFn : undefined)
  }
  if (tplStart >= 0) {
    /** Line after the template comment header. */
    const afterComment = generated.indexOf('\n', tplStart) + 1
    /** Next top-level `const` declaration. */
    const nextConst = generated.indexOf('\nconst ', afterComment + 1)
    /** Next top-level JSDoc comment header. */
    const nextComment = generated.indexOf('\n/** ', afterComment + 1)
    /** Nearest section terminator offset. */
    const stop =
      nextConst > 0 && nextComment > 0
        ? Math.min(nextConst, nextComment)
        : nextConst > 0
          ? nextConst
          : nextComment
    return stop > 0 ? generated.slice(tplStart, stop) : generated.slice(tplStart)
  }
  return ''
}
