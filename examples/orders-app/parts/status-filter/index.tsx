import { definePart } from '@migaia/part-host'

export default definePart({
  component: 'StatusFilter',
  props: { value: 'string' },
  events: ['change'],
  eventPayloads: { change: 'order-query' },
  container: true
})

/** Status filter bar part for `orders-app`. */
export function StatusFilter() {
  return null
}
