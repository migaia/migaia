import { EVENT_SOURCE_KIND_NAME, type IEventSourceDescriptor } from '../extension-kinds.ts'
import type { ICatalogView } from '../types.ts'

/**
 * Event-source definitions by event name, per catalog view. Built with one pass over `all()` the
 * first time a view is asked and reused for the rest of that view's life, so each rule call is
 * constant time.
 */
const SOURCES_BY_VIEW = new WeakMap<ICatalogView, ReadonlyMap<string, IEventSourceDescriptor>>()

/** Builds the event name index of one view. */
function buildIndex(catalog: ICatalogView): ReadonlyMap<string, IEventSourceDescriptor> {
  /** Index under construction. */
  const index = new Map<string, IEventSourceDescriptor>()
  for (const descriptor of catalog.all())
    if (descriptor.kind === EVENT_SOURCE_KIND_NAME)
      index.set((descriptor as IEventSourceDescriptor).event, descriptor as IEventSourceDescriptor)
  return index
}

/** Event-source definition whose `event` is the given name, if the catalog has one. */
export function eventSourceOf(
  catalog: ICatalogView,
  event: string
): IEventSourceDescriptor | undefined {
  /** Cached index of this view. */
  let index = SOURCES_BY_VIEW.get(catalog)
  if (index === undefined) {
    index = buildIndex(catalog)
    SOURCES_BY_VIEW.set(catalog, index)
  }
  return index.get(event)
}
