import { Skeleton } from '@migaia/part-plugin-shadcn/ui/skeleton'
import { TableCell, TableRow } from '@migaia/part-plugin-shadcn/ui/table'
import type { IColumn } from '@migaia/part-host'

/** Placeholder DataTable row shown while the first page loads. */
export function DataTableSkeletonRow(props: { readonly columns: readonly IColumn[] }) {
  return (
    <TableRow>
      {props.columns.map((c, colIndex) => (
        <TableCell key={`${colIndex}-${c.field}-${c.header}`}>
          <Skeleton className="h-4 w-20" />
        </TableCell>
      ))}
    </TableRow>
  )
}
