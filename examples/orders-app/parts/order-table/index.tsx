import { definePart } from '@migaia/part-host'

export default definePart({
  component: 'OrderTable',
  props: { rows: 'array', total: 'number' },
  events: []
})

/** Orders table part for `orders-app`. */
export function OrderTable() {
  return null
}
