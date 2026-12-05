/**
 * Selects of the inspector layout editor, in rows (flex, grid, box model, child span): each shows
 * the stored value or the unset choice, and sends a field edit.
 */
import { defineHelper } from '@migaia/part-host'
import type { ILayoutView, ISpacingTokenOption } from './e4-ops.ts'
import {
  countChoices,
  justifyChoices,
  spacingChoices,
  wrapChoices,
  type ILayoutCatalog,
  type ILayoutChoice
} from './layout-choices.ts'
import { LAYOUT_UNSET } from './layout-field-patch.ts'

/** Select of `field` labelled `label`, showing `value`; `unset` puts the unset choice first. */
function layoutSelect(
  field: string,
  label: string,
  value: string,
  choices: readonly ILayoutChoice[],
  catalog: ILayoutCatalog,
  unset = true
) {
  return {
    key: field,
    field,
    testId: `layout-${field.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
    label,
    value: value === '' ? LAYOUT_UNSET : value,
    placeholder: catalog.layoutUnset,
    choices: unset ? [{ value: LAYOUT_UNSET, label: catalog.layoutUnset }, ...choices] : choices
  }
}

/** Selects of the layout editor showing `view`, spacing offered from `spacing`. */
export function layoutSelects(
  view: ILayoutView,
  spacing: readonly ISpacingTokenOption[],
  catalog: ILayoutCatalog
) {
  /** Spacing token choices. */
  const tokens = spacingChoices(spacing)
  /** Grid column select; its test id names the grid. */
  const columns = layoutSelect(
    'columns',
    catalog.layoutGridCols,
    view.columns,
    countChoices(catalog.layoutGridCols),
    catalog
  )
  return {
    flexSelects: [
      layoutSelect('wrap', catalog.layoutWrap, view.wrap, wrapChoices(catalog), catalog, false),
      layoutSelect('gap', catalog.layoutGap, view.gap, tokens, catalog)
    ],
    gridSelects: [
      layoutSelect(
        'justify',
        catalog.layoutJustify,
        view.justify,
        justifyChoices(catalog),
        catalog
      ),
      { ...columns, testId: 'layout-grid-columns' }
    ],
    boxSelects: [
      layoutSelect('padding', catalog.layoutPadding, view.padding, tokens, catalog),
      layoutSelect('margin', catalog.layoutMargin, view.margin, tokens, catalog)
    ],
    spanSelects: [
      layoutSelect(
        'colSpan',
        catalog.layoutColSpan,
        String(view.colSpan || ''),
        countChoices(''),
        catalog
      ),
      layoutSelect(
        'rowSpan',
        catalog.layoutRowSpan,
        String(view.rowSpan || ''),
        countChoices(''),
        catalog
      )
    ]
  }
}

export default defineHelper({})
