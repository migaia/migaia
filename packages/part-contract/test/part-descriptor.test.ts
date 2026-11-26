/**
 * Acceptance tests for part descriptor contract validation: verifies all built-in part library
 * units pass `validateDescriptor`, malformed examples fail with `DESCRIPTOR_INVALID`, and
 * components extracted by `partom extract` satisfy the descriptor contract.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { ERROR_SOURCE } from '../src/error-code.ts'
import {
  PartContractErrorCode,
  validateDescriptor,
  type IDescriptor,
  type MaterialCategory
} from '../src/index.ts'

/** Minimal prop spec shape read from scanned `definePart` configs. */
type IHostPropSpec = string | { readonly type: string; readonly options?: readonly string[] }

/** Minimal scanned unit shape returned by `@migaia/part-host`'s `scanProject`. */
type IScannedPartUnit = {
  readonly id: string
  readonly kind: string
  readonly config: {
    readonly kind: string
    readonly component?: string
    readonly library?: string
    readonly props?: Readonly<Record<string, IHostPropSpec>>
    readonly events?: readonly string[]
  }
}

/** Temporary directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Maps a `definePart` prop spec into a JSON Schema fragment accepted by `validateDescriptor`. */
function propSpecToJsonSchema(spec: IHostPropSpec): Readonly<Record<string, unknown>> {
  /** Base prop type string. */
  const rawType = typeof spec === 'string' ? spec : spec.type
  /** Enumerated string choices when declared. */
  const options = typeof spec === 'string' ? undefined : spec.options
  if (rawType === 'string') {
    return options && options.length > 0
      ? { type: 'string', enum: [...options] }
      : { type: 'string' }
  }
  if (rawType === 'number') return { type: 'number' }
  if (rawType === 'boolean') return { type: 'boolean' }
  if (rawType === 'array' || rawType === 'columns') return { type: 'array' }
  if (rawType === 'object' || rawType === 'resource') return { type: 'object' }
  return {}
}

/** Maps a part library prefix to its canonical `MaterialCategory`. */
function categoryForLibrary(library: string | undefined): MaterialCategory {
  if (library === 'layout') return 'layout'
  if (library?.startsWith('chart')) return 'chart'
  if (library === 'graphics') return 'graphics'
  return 'component'
}

/** Converts a scanned `definePart` unit into a contract `IDescriptor` (`name@1`). */
function toContractPartDescriptor(unit: IScannedPartUnit): IDescriptor {
  /** Normalized contract descriptor id (`<namespace>.<name>@1`). */
  const normalizedName = unit.id.replace(/:/g, '.')
  const descriptorId = `${normalizedName}@1`
  /** JSON Schema property definitions compiled from `unit.config.props`. */
  const properties: Record<string, Readonly<Record<string, unknown>>> = {}
  for (const [propName, spec] of Object.entries(unit.config.props ?? {})) {
    properties[propName] = propSpecToJsonSchema(spec)
  }
  /** Component event declarations mapped from `unit.config.events`. */
  const events: Record<string, { readonly kind: 'component' }> = {}
  for (const eventName of unit.config.events ?? []) {
    events[eventName] = { kind: 'component' }
  }
  return {
    kind: 'part',
    id: descriptorId,
    args: { type: 'object', properties },
    ...(Object.keys(events).length > 0 ? { events } : {}),
    editor: {
      category: categoryForLibrary(unit.config.library),
      examples: [{ title: `Default ${unit.id}`, node: { tag: descriptorId } }]
    }
  }
}

/** Captures the coded error thrown by `run`. */
function captureError(run: () => unknown): {
  readonly source?: string
  readonly code?: string
  readonly message: string
  readonly cause?: unknown
} {
  try {
    run()
  } catch (error) {
    return error as {
      readonly source?: string
      readonly code?: string
      readonly message: string
      readonly cause?: unknown
    }
  }
  return { message: '' }
}

describe('part descriptor contract validation', () => {
  it('validates every built-in part descriptor across shadcn, layouts, chart, and graphics plugins', async () => {
    /** Temporary project enabling every part library plugin. */
    const dir = mkdtempSync(join(tmpdir(), 'part-contract-scan-'))
    tempDirs.push(dir)
    /** Absolute workspace plugin directories scanned for part units. */
    const pluginDirs = [
      resolve(import.meta.dirname, '../../part-plugin-shadcn'),
      resolve(import.meta.dirname, '../../part-layouts'),
      resolve(import.meta.dirname, '../../part-plugin-chart/src/echarts'),
      resolve(import.meta.dirname, '../../part-plugin-chart/src/lightweight'),
      resolve(import.meta.dirname, '../../part-plugin-chart/src/recharts'),
      resolve(import.meta.dirname, '../../part-plugin-chart/src/vega'),
      resolve(import.meta.dirname, '../../part-plugin-graphics')
    ]
    writeFileSync(join(dir, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'parts' }))
    writeFileSync(
      join(dir, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ${JSON.stringify(pluginDirs)} })\n`
    )

    /** Built `@migaia/part-host` scanner module URL. */
    const hostUrl = pathToFileURL(
      resolve(import.meta.dirname, '../../part-host/dist/index.js')
    ).href
    /** Loaded scanner entry. */
    const hostMod = (await import(hostUrl)) as {
      readonly scanProject: (root: string) => Promise<{
        readonly units: ReadonlyMap<string, IScannedPartUnit>
      }>
    }
    /** Scanned project containing all plugin part units. */
    const project = await hostMod.scanProject(dir)
    /** All scanned part units across the enabled libraries. */
    const partUnits = [...project.units.values()].filter((unit) => unit.kind === 'part')
    expect(partUnits.length).toBeGreaterThanOrEqual(65)

    for (const unit of partUnits) {
      /** Contract descriptor built from the scanned part unit. */
      const descriptor = toContractPartDescriptor(unit)
      expect(() => validateDescriptor(descriptor)).not.toThrow()
    }
  })

  it('rejects part descriptors whose example props violate the args schema with DESCRIPTOR_INVALID', () => {
    /** Valid part descriptor with full editor hints, slots, styleHooks, and matching example. */
    const validDialog: IDescriptor = {
      kind: 'part',
      id: 'shadcn.dialog@1',
      args: {
        type: 'object',
        properties: {
          open: { type: 'boolean' },
          size: { type: 'string', enum: ['default', 'sm'] }
        },
        required: ['open']
      },
      events: {
        'open-change': {
          kind: 'component',
          cancelable: false,
          detail: { type: 'object', properties: { open: { type: 'boolean' } } }
        }
      },
      slots: {
        trigger: { max: 1, categories: ['component'] },
        content: {}
      },
      behavior: {
        semantics: { role: 'dialog' },
        focus: { trap: true },
        dismiss: { escape: true, outside: true },
        layer: 'top'
      },
      styleHooks: { width: 'length', accent: 'color' },
      editor: {
        category: 'component',
        controls: {
          open: { control: 'toggle' },
          size: { control: 'select', options: ['default', 'sm'] }
        },
        drop: { root: 'never', children: true },
        examples: [
          {
            title: 'Open small dialog',
            node: { tag: 'shadcn.dialog@1', facets: { props: { open: true, size: 'sm' } } }
          }
        ],
        preview: { tag: 'shadcn.dialog@1', facets: { props: { open: true } } }
      }
    }
    expect(() => validateDescriptor(validDialog)).not.toThrow()

    /** Invalid example: `open` is a string instead of boolean and `size` is outside the enum. */
    const badExampleError = captureError(() =>
      validateDescriptor({
        ...validDialog,
        editor: {
          ...validDialog.editor,
          examples: [
            {
              title: 'Broken dialog example',
              node: {
                tag: 'shadcn.dialog@1',
                facets: { props: { open: 'yes', size: 'giant' } }
              }
            }
          ]
        }
      })
    )
    expect(badExampleError.source).toBe(ERROR_SOURCE)
    expect(badExampleError.code).toBe(PartContractErrorCode.descriptorInvalid)
    expect(badExampleError.message).toContain('examples.0')

    /** Malformed preview node tree preserves the underlying blueprint error on `cause`. */
    const badPreviewError = captureError(() =>
      validateDescriptor({
        ...validDialog,
        editor: {
          category: 'component',
          preview: { tag: '' }
        }
      })
    )
    expect(badPreviewError.source).toBe(ERROR_SOURCE)
    expect(badPreviewError.code).toBe(PartContractErrorCode.descriptorInvalid)
    expect(badPreviewError.cause).toBeInstanceOf(Error)
  })

  it('validates part descriptors extracted by partom extract', async () => {
    /** Sample standalone React component passed through `extractPartFromSource`. */
    const sampleSource = [
      'import type { ReactNode } from "react"',
      'export type IMetricTileProps = {',
      '  readonly title: string',
      '  readonly value: number',
      '  readonly tone?: "neutral" | "positive" | "negative"',
      '  readonly compact?: boolean',
      '  readonly onSelect?: () => void',
      '  readonly children?: ReactNode',
      '}',
      'export function MetricTile(props: IMetricTileProps) {',
      '  return <div onClick={props.onSelect}>{props.title}: {props.value}{props.children}</div>',
      '}'
    ].join('\n')

    /** `partom-cli` extractor module URL loaded dynamically. */
    const extractUrl = pathToFileURL(
      resolve(import.meta.dirname, '../../partom-cli/src/extract.ts')
    ).href
    /** Loaded extractor module. */
    const extractMod = (await import(extractUrl)) as {
      readonly extractPartFromSource: (
        source: string,
        filePath: string
      ) => {
        readonly component: string
        readonly partId: string
        readonly props: Readonly<Record<string, IHostPropSpec>>
        readonly events: readonly string[]
        readonly container: boolean
      }
    }
    /** Extracted part metadata from `sampleSource`. */
    const extracted = extractMod.extractPartFromSource(sampleSource, 'MetricTile.tsx')
    expect(extracted.component).toBe('MetricTile')
    expect(extracted.partId).toBe('metric-tile')
    expect(extracted.container).toBe(true)
    expect(extracted.events).toContain('select')

    /** Contract descriptor constructed from the extracted part. */
    const extractedDescriptor = toContractPartDescriptor({
      id: extracted.partId,
      kind: 'part',
      config: {
        kind: 'part',
        component: extracted.component,
        props: extracted.props,
        events: extracted.events
      }
    })
    expect(() => validateDescriptor(extractedDescriptor)).not.toThrow()
  })
})
