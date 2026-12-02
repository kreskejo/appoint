import {
  Table as TableNew,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
  TableFooter,
  TableCaption,
} from "./TableNew";

export const TableNewExampleComponent = () => (
  <TableNew>
    <TableHeader>
      <TableRow>
        <TableHead>Header Column 1</TableHead>
        <TableHead>Header Column 2</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow>
        <TableCell>Row 1, Cell 1</TableCell>
        <TableCell>Row 1, Cell 2</TableCell>
      </TableRow>
      <TableRow>
        <TableCell>Row 2, Cell 1</TableCell>
        <TableCell>Row 2, Cell 2</TableCell>
      </TableRow>
    </TableBody>
    <TableFooter>
      <TableRow>
        <TableCell>Row 3(footer), Cell 1</TableCell>
        <TableCell>Row 3(footer), Cell 2</TableCell>
      </TableRow>
    </TableFooter>
    <TableCaption>Table Caption</TableCaption>
  </TableNew>
);

