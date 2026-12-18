/**
 * Code-derived 28-kind metadata taxonomy (`@migaia/part-host`).
 *
 * Derives all 16 `defineXXX` authored unit kinds directly from `DEFINE_OF` so any new factory added
 * to the host toolchain is automatically visible to the Material Management Center and caught by
 * tests if missing.
 */
import { DEFINE_OF } from './scan-plugins.ts'

/** Top-level taxonomy group (`A`–`F`). */
export type IMetadataTaxonomyGroup =
  | 'authored'
  | 'declarative'
  | 'project'
  | 'node-vocabulary'
  | 'plugin-capabilities'
  | 'delivery'

/** One canonical metadata kind entry in the Material Management Center taxonomy. */
export type IMetadataTaxonomyEntry = {
  readonly index: number
  readonly id: string
  readonly group: IMetadataTaxonomyGroup
  readonly factory?: string
  readonly location: string
  readonly supportsCrud: boolean
  readonly summary: string
}

/** 16 authored unit kinds derived from `DEFINE_OF` (1..16). */
const AUTHORED_META: Readonly<Record<string, { readonly dir: string; readonly summary: string }>> =
  {
    part: {
      dir: 'parts/',
      summary: 'Typed props, event payloads, slots, editor examples, preview, used-by'
    },
    theme: { dir: 'themes/', summary: 'Token table, dark/light swatches, live preview' },
    style: {
      dir: 'styles/',
      summary: 'Rules of one component: corners, shadows, colours, states; styled nodes'
    },
    rules: {
      dir: 'rules/',
      summary: 'Values a canvas, editor or service follows, each with a name and limits'
    },
    store: {
      dir: 'stores/',
      summary: 'Scope, persist, initial shape, reducer/actions, emit/source, readers/writers'
    },
    derive: { dir: 'derives/', summary: 'Reads, compute, cache, async, incremental, schedule' },
    resource: {
      dir: 'resources/',
      summary: 'Operations with input/output, reads, tags, invalidation, paginate, engine'
    },
    effect: {
      dir: 'effects/',
      summary: 'Input/result, reads, writes, resources, features, raises, schedule'
    },
    context: { dir: 'contexts/', summary: 'Fields to store bindings, providers, consumers' },
    model: { dir: 'models/', summary: 'Fields and types, used by forms and resources' },
    hook: { dir: 'hooks/', summary: 'Signature, used by page nodes' },
    helper: { dir: 'helpers/', summary: 'Pure data exports, used by units' },
    messages: {
      dir: 'messages/',
      summary: 'Namespaces, keys, zh/en side by side, missing/unused checks'
    },
    errors: {
      dir: 'errors/',
      summary: 'Error domain source, codes with severity/message, raised by, handled by'
    },
    layout: { dir: 'layouts/', summary: 'Regions/slots and pages using the layout' },
    flow: {
      dir: 'flows/',
      summary:
        'Steps, transitions (derive conditions), needed Features, enabled or missing capabilities'
    }
  }

/** Canonical ordered list of the 16 authored unit kind ids matching `DEFINE_OF`. */
const AUTHORED_ORDER: readonly string[] = [
  'part',
  'theme',
  'style',
  'rules',
  'store',
  'derive',
  'resource',
  'effect',
  'context',
  'model',
  'hook',
  'helper',
  'messages',
  'errors',
  'layout',
  'flow'
]

/** Builds the 28-kind taxonomy combining code-derived `DEFINE_OF` entries with groups B–F. */
function buildMetadataTaxonomy(): readonly IMetadataTaxonomyEntry[] {
  const entries: IMetadataTaxonomyEntry[] = []
  let idx = 1

  // Group A (1..16): Authored unit kinds derived from `DEFINE_OF`.
  for (const kind of AUTHORED_ORDER) {
    const factory = DEFINE_OF[kind]
    if (factory === undefined) continue
    const meta = AUTHORED_META[kind]
    entries.push({
      index: idx,
      id: kind,
      group: 'authored',
      factory,
      location: meta?.dir ?? `${kind}s/`,
      supportsCrud: true,
      summary: meta?.summary ?? kind
    })
    idx += 1
  }
  // Automatically include any newly added `DEFINE_OF` factory not yet in `AUTHORED_ORDER`.
  for (const [kind, factory] of Object.entries(DEFINE_OF)) {
    if (AUTHORED_ORDER.includes(kind)) continue
    entries.push({
      index: idx,
      id: kind,
      group: 'authored',
      factory,
      location: `${kind}s/`,
      supportsCrud: true,
      summary: `${factory} unit`
    })
    idx += 1
  }

  // Group B (17..19): Declarative JSON kinds.
  entries.push(
    {
      index: idx++,
      id: 'page',
      group: 'declarative',
      location: 'pages/*.json',
      supportsCrud: true,
      summary: 'Route, parent/layout, guard, title, node tree, bound data, preview'
    },
    {
      index: idx++,
      id: 'fragment',
      group: 'declarative',
      location: 'fragments/*.json',
      supportsCrud: true,
      summary: 'Params, slots, reusable subtree, used-by'
    },
    {
      index: idx++,
      id: 'http-api',
      group: 'declarative',
      location: 'resources/*.api.json',
      supportsCrud: true,
      summary: 'Imported HTTP API operations, schemas, generated resource'
    }
  )

  // Group C (20..22): Project-level metadata.
  entries.push(
    {
      index: idx++,
      id: 'project-config',
      group: 'project',
      location: 'part.config.ts',
      supportsCrud: true,
      summary: 'Plugins, router, http, libraries, pluginOptions, strictMetadata'
    },
    {
      index: idx++,
      id: 'project-identity',
      group: 'project',
      location: 'part.project.json',
      supportsCrud: true,
      summary: 'Project org, id, title, metadataMode, upstream'
    },
    {
      index: idx++,
      id: 'library-lock',
      group: 'project',
      location: 'part.libs.lock.json',
      supportsCrud: true,
      summary: 'Pinned library versions and upgrade diff'
    }
  )

  // Group D (23..26): Node-level vocabularies with usages.
  entries.push(
    {
      index: idx++,
      id: 'node-layers',
      group: 'node-vocabulary',
      location: 'pages/*.json#layers',
      supportsCrud: false,
      summary:
        'props, bind, on, when, template, hooks, form, boundary, aria, data, style, motion, context, slots'
    },
    {
      index: idx++,
      id: 'event-steps',
      group: 'node-vocabulary',
      location: 'pages/*.json#steps',
      supportsCrud: false,
      summary:
        'effect, resource, set, patch, dispatch, invalidate, dialog, navigate, download, all, transaction, locale, theme, title, clipboard, scrollTo'
    },
    {
      index: idx++,
      id: 'event-modifiers',
      group: 'node-vocabulary',
      location: 'pages/*.json#modifiers',
      supportsCrud: false,
      summary:
        'debounce, throttle, once, prevent, stop, self, key, outside, exact, longpress, swipe, drag'
    },
    {
      index: idx++,
      id: 'event-sources',
      group: 'node-vocabulary',
      location: 'pages/*.json#events',
      supportsCrud: false,
      summary:
        'Standard DOM and observer events (click, submit, visible, reach-end, resize, mutate, media-query)'
    }
  )

  // Group E (27): Plugin extension capabilities.
  entries.push({
    index: idx++,
    id: 'plugin-capabilities',
    group: 'plugin-capabilities',
    location: 'plugins/*/plugin.json',
    supportsCrud: false,
    summary:
      'Layer, store, resource, context, router, form emitters; schema adapters; HTTP features; business Feature providers; build enhancers; app-root wrappers'
  })

  // Group F (28): Delivery objects.
  entries.push({
    index: idx++,
    id: 'delivery-objects',
    group: 'delivery',
    location: 'catalog/delivery',
    supportsCrud: false,
    summary: 'Library projects, presets, named versions (checkpoints), builds, environments, assets'
  })

  return entries
}

/** Complete code-derived 28-kind metadata taxonomy for the Material Management Center. */
export const METADATA_TAXONOMY: readonly IMetadataTaxonomyEntry[] = buildMetadataTaxonomy()

/** Returns any `DEFINE_OF` unit kind missing from `METADATA_TAXONOMY` (empty when complete). */
export function findMissingTaxonomyKinds(): readonly string[] {
  const present = new Set(METADATA_TAXONOMY.map((e) => e.id))
  const missing: string[] = []
  for (const kind of Object.keys(DEFINE_OF)) {
    if (!present.has(kind)) missing.push(kind)
  }
  return missing
}
