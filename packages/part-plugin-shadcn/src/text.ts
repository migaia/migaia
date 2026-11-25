/**
 * Canonical strings of the package: descriptor titles, descriptions, keywords and example titles,
 * merge reasons, element hooks, accessible labels and error messages. Every other module imports
 * from here instead of spelling a string twice.
 */

/**
 * Hook attributes of the confirm dialog elements. This package renders those elements, so it owns
 * the names; replacement fragments, workbench, console and editor-demo import them from here.
 */
export const PartDialogAttribute = {
  /** On the dialog content element; value is the dialog `name`. */
  dialog: 'data-part-dialog',
  /** On the single confirm button rendered when no `choices` are given. */
  confirm: 'data-part-confirm',
  /** On each input of the dialog; value is `match` or the field name. */
  field: 'data-part-field',
  /** On each button; value is the choice id (`cancel` on the fixed cancel button). */
  choice: 'data-part-choice'
} as const

/** One confirm dialog hook. */
export type PartDialogAttribute = keyof typeof PartDialogAttribute

/** Attribute on the scroll-area root; its value is the `orientation` prop. */
export const SCROLL_AREA_ATTRIBUTE = 'data-scroll-area'

/** Attribute marking the injected `<style>` element; one per document. */
export const STYLE_ATTRIBUTE = 'data-part-ui-styles'

/** Class prefix of every part element (`pu-<part name>`). */
export const CLASS_PREFIX = 'pu-'

/** Choice id carried by the fixed cancel button's hook; never part of a result. */
export const CANCEL_CHOICE = 'cancel'

/** Choice id of the single confirm button when no `choices` are given. */
export const CONFIRM_CHOICE = 'confirm'

/** Why an official sub-component is part of another part instead of its own part. */
export const MergedReason = {
  portal: 'Radix Portal is internal structure of the content part; it cannot be placed alone.',
  overlay:
    'Radix Overlay is rendered by the content part as its backdrop; it cannot be placed alone.',
  slot: 'asChild is not delivered; parts never turn into other parts (use button href instead).',
  dayPicker: 'react-day-picker renders the grid, caption and day buttons as one calendar.',
  chart: 'Expressed by the rc-chart configuration of part-plugin-chart inside the chart fragment.',
  indicator: 'Radix Indicator only renders inside its control and is drawn by that part.',
  highlight: 'The highlighting hook runs inside code-block-content and maps tokens to lines.',
  commandDialog: 'CommandDialog is a composition; it is delivered as the command-dialog fragment.',
  hook: 'A React hook without user interface; the owning part uses it internally.',
  provider: 'A context provider without user interface; the root part provides the context.',
  viewport: 'Radix Viewport is switched by the navigation-menu-root viewport prop.',
  scrollbar: 'Radix ScrollBar, Thumb and Corner are internal structure of scroll-area.',
  selectScroll: 'Radix scroll buttons are internal structure of select-content.',
  toastFunction: 'The toast() function is expressed by the toast.show and toast.dismiss effects.'
} as const

/** Intentional deviations from the official pages, listed in the component table. */
export const ShadcnNote = {
  resizableDirection:
    'The official page uses the v4 orientation prop; this package keeps react-resizable-panels 3 and its direction prop.'
} as const

/** Words of a part name in title case: `dialog-content` → `Dialog Content`. */
function titleCase(name: string): string {
  return name
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/** Descriptor texts built from a part, fragment or effect name. */
export const ShadcnText = {
  /** Title of a part shown in the palette and inspector. */
  title: (name: string): string => titleCase(name),
  /** Description of a part: which official component it belongs to. */
  description: (name: string, component: string): string =>
    `${titleCase(name)}: one part of the shadcn/ui ${titleCase(component)} component.`,
  /** Title of a part's palette example. */
  example: (name: string): string => `${titleCase(name)} example`,
  /** Title of a fragment. */
  fragmentTitle: (name: string): string => `${titleCase(name)} (fragment)`,
  /** Description of a fragment. */
  fragmentDescription: (name: string): string =>
    `${titleCase(name)} composed of shadcn/ui parts; copy it inline to take it apart.`,
  /** Title of an effect. */
  effectTitle: (name: string): string => `Toast: ${name.slice('toast.'.length)}`,
  /** Default label of the fixed cancel button of the confirm dialog. */
  cancel: 'Cancel',
  /** Default label of the confirm button when no `choices` are given. */
  confirm: 'Confirm',
  /** Accessible label of the dialog and sheet close button. */
  close: 'Close',
  /** Accessible label of the breadcrumb navigation. */
  breadcrumb: 'breadcrumb',
  /** Accessible label of the pagination navigation. */
  pagination: 'pagination',
  /** Text of the previous-page link. */
  previous: 'Previous',
  /** Text of the next-page link. */
  next: 'Next',
  /** Accessible text of an ellipsis. */
  more: 'More',
  /** Accessible label of the spinner. */
  loading: 'Loading',
  /** Accessible label of the sidebar trigger. */
  toggleSidebar: 'Toggle Sidebar',
  /** Accessible label of the scroll-to-latest button. */
  scrollToLatest: 'Scroll to latest',
  /** Text of the copy button. */
  copy: 'Copy',
  /** Text of the copy button after a successful copy. */
  copied: 'Copied',
  /** Accessible label of the previous carousel slide button. */
  previousSlide: 'Previous slide',
  /** Accessible label of the next carousel slide button. */
  nextSlide: 'Next slide',
  /** Placeholder of the date picker button. */
  pickDate: 'Pick a date',
  /** Placeholder of the combobox button. */
  selectOption: 'Select an option…',
  /** Empty text of the combobox list. */
  noResults: 'No results found.',
  /** Placeholder of the data table filter input. */
  filter: 'Filter…',
  /** Default sample text of text and leaf parts in palette examples. */
  sample: 'Text'
} as const

/** Messages of `part.ui` errors. */
export const ShadcnErrorText = {
  /** `TOASTER_MISSING`: no toaster with the id mounted within the wait. */
  toasterMissing: (id: string): string =>
    `no toaster@1 with id "${id}" mounted within the wait; place one at the page root`,
  /** `TOASTER_DUPLICATE`: a second toaster with an already mounted id. */
  toasterDuplicate: (id: string): string =>
    `a toaster@1 with id "${id}" is already mounted; this one renders nothing`,
  /** `HIGHLIGHT_FAILED`: shiki loading or highlighting failed. */
  highlightFailed: (language: string): string =>
    `code highlighting for language "${language}" failed; the code renders as plain text`
} as const

/** Id of the default notification area when `toaster@1` has no `id`. */
export const DEFAULT_TOASTER = 'default'

/** Name of the shadcn part plugin; also its host plugin name. */
export const SHADCN_PLUGIN = 'part-shadcn'
