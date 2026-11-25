import { defineStore } from '@migaia/part-host'

/** Operator-level UI preferences and global back-office status state. */
export type IAdminUiState = {
  readonly currency: string
  readonly locale: string
  readonly theme: string
  readonly brandName: string
  readonly density: string
  readonly lastClipboard: string
  readonly storefrontUrl: string
  readonly newProductResult: string
}

/** Initial state for the Acme Commerce Back Office shell store. */
export const initialAdminUi: IAdminUiState = {
  currency: 'USD',
  locale: 'en',
  theme: 'light',
  brandName: 'Acme Commerce',
  density: 'comfortable',
  lastClipboard: '',
  storefrontUrl: 'https://store.acme.example/preview',
  newProductResult: 'none'
}

/** Built-in app-scoped store backing operator preferences, theme, locale, and shell feedback. */
export default defineStore({
  initial: 'initialAdminUi',
  scope: 'app'
})
