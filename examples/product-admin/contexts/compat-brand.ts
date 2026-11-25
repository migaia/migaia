import { defineContext } from '@migaia/part-host'

/**
 * Native React Context interop provider (`emit: 'react-context'`) exposing operator brand and
 * locale.
 */
export default defineContext({
  emit: 'react-context',
  fields: {
    brandName: { store: 'admin-ui', select: 'brandName' },
    locale: { store: 'admin-ui', select: 'locale' }
  }
})
