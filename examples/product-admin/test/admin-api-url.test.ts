/**
 * The product admin example reads its data from a backend it names by full address, as a project
 * with its own backend does. A path relative to the page reaches no backend once the app runs under
 * the platform's preview and environment addresses.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Root of the product admin example. */
const ROOT = resolve(import.meta.dirname, '..')

/** Folders whose files send requests or name request addresses. */
const FOLDERS = ['resources', 'effects', 'pages', 'helpers'] as const

/** Texts of every file in the request folders, as `[relative path, text]`. */
function sources(): [string, string][] {
  /** Collected files. */
  const found: [string, string][] = []
  // Fixed list of four folders.
  for (const folder of FOLDERS) {
    for (const file of readdirSync(resolve(ROOT, folder))) {
      found.push([`${folder}/${file}`, readFileSync(resolve(ROOT, folder, file), 'utf8')])
    }
  }
  return found
}

describe('product admin backend address', () => {
  it('is one full address ending in /demo/admin, declared once', () => {
    /** Files that spell the backend address. */
    const declaring = sources().filter(([, text]) => /https?:\/\/[^'"`\s]+\/demo\/admin/.test(text))
    // The page JSON cannot import a constant, so the export link spells the address too.
    expect(declaring.map(([path]) => path).sort()).toEqual([
      'helpers/admin-api.ts',
      'pages/products.json'
    ])
  })

  it('sends no request to a path relative to the page', () => {
    /** Files that still name the old relative path. */
    const relative = sources().filter(([, text]) => text.includes('/__api/admin'))
    expect(relative.map(([path]) => path)).toEqual([])
  })
})
