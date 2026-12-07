/**
 * Project-local plugin standing in for the back office team's interface plugin: it provides the
 * `approval` and `notify` Features the refund approval flow needs. Removing it from
 * `part.config.ts` leaves that flow disabled, and the editor and `partom flows` name both missing
 * capabilities.
 */
import { join } from 'node:path'
import type { IPartPlugin } from '@migaia/part-host'

/** Runtime module holding the Feature objects. */
const FEATURES_MODULE = join(import.meta.dirname, 'features.ts')

/** Plugin contract read by the scanner. */
const plugin: IPartPlugin = {
  name: 'demo-backend',
  features: {
    approval: { modulePath: FEATURES_MODULE, exportName: 'approval' },
    notify: { modulePath: FEATURES_MODULE, exportName: 'notify' }
  }
}

export default plugin
