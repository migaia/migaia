import { defineContext } from '@migaia/part-host'

/**
 * Zero-dependency signal-based context provider (`emit: 'signal-context'`) exposing density and
 * locale.
 */
export default defineContext({
  emit: 'react-context',
  fields: {
    density: { store: 'admin-ui', select: 'density' },
    locale: { store: 'admin-ui', select: 'locale' }
  }
})
