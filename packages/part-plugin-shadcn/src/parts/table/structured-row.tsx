/** Structured table row sub-component for `shadcn:table`. */
import { TableCell, TableRow } from '../../ui/table.tsx'

/** Structured column definition for `ShadcnTable`. */
export type ISimpleTableColumn = {
  readonly key: string
  readonly header: string
}

/** Structured row record for `ShadcnTable`. */
export type ISimpleTableRow = Readonly<Record<string, unknown>> & { readonly id?: string | number }

/** Props accepted by `StructuredTableRow`. */
type IStructuredTableRowProps = {
  readonly row: ISimpleTableRow
  readonly columns: readonly ISimpleTableColumn[]
}

/** Renders one structured table row across the declared columns (keeps callback nesting to 1 level). */
export function StructuredTableRow(props: IStructuredTableRowProps) {
  return (
    <TableRow>
      {props.columns.map((col, colIndex) => (
        <TableCell key={`${colIndex}-${col.key}`}>{String(props.row[col.key] ?? '')}</TableCell>
      ))}
    </TableRow>
  )
}
