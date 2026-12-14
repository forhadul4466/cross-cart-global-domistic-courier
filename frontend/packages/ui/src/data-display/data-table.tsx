'use client';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  useReactTable, getCoreRowModel, getSortedRowModel, getFilteredRowModel,
  getPaginationRowModel, flexRender, ColumnDef, SortingState, ColumnFiltersState,
  VisibilityState, Row, RowData, Cell,
} from '@tanstack/react-table';
import { cn } from '@crosscart/utils';
import { Download, ChevronUp, ChevronDown, ChevronsUpDown, AlertTriangle, RefreshCw, Inbox, Search } from 'lucide-react';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Pagination } from '../primitives/pagination';
import { Skeleton } from '../primitives/skeleton';
import { EmptyState } from '../primitives/empty-state';
import { ToolbarCard } from '../components/filter-bar';

declare module '@tanstack/react-table' {
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Extra classes for this column's header and cells (for example responsive hiding). */
    className?: string;
  }
}

const DEFAULT_PAGE_SIZES = [10, 20, 50];

const isActionColumn = (def: ColumnDef<any, any>) => !('accessorKey' in def) && !('accessorFn' in def);

const headerText = (def: ColumnDef<any, any>, id: string) => (typeof def.header === 'string' ? def.header : id);

const renderCell = (cell: Cell<any, any>) =>
  cell.column.columnDef.cell
    ? flexRender(cell.column.columnDef.cell, cell.getContext())
    : String(cell.getValue() ?? '—');

interface MobileRowCardProps {
  row: Row<any>;
  onRowClick?: (row: any) => void;
  rowClassName?: string;
  custom?: (row: any) => React.ReactNode;
}

/** One row as a card on small screens. Uses `custom` when given, else label/value pairs. */
function MobileRowCard({ row, onRowClick, rowClassName, custom }: MobileRowCardProps) {
  const cells = row.getVisibleCells();
  const selectCell = cells.find((c) => c.column.id === 'select');
  const dataCells = cells.filter((c) => c.column.id !== 'select' && !isActionColumn(c.column.columnDef));
  const actionCells = cells.filter((c) => c.column.id !== 'select' && isActionColumn(c.column.columnDef));
  const [titleCell, ...detailCells] = dataCells;
  const open = () => onRowClick?.(row.original);

  return (
    <div
      role={onRowClick ? 'button' : undefined}
      tabIndex={onRowClick ? 0 : undefined}
      onClick={onRowClick ? open : undefined}
      onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } } : undefined}
      className={cn('rounded-xl border border-border bg-card p-4 shadow-card', onRowClick && 'cursor-pointer active:bg-soft-green/60', rowClassName)}
    >
      {custom ? (
        custom(row.original)
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">
              {titleCell && renderCell(titleCell)}
            </div>
            {selectCell && <div onClick={(e) => e.stopPropagation()}>{renderCell(selectCell)}</div>}
          </div>
          {detailCells.length > 0 && (
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              {detailCells.map((cell) => (
                <div key={cell.id} className="min-w-0">
                  <dt className="text-muted-foreground">{headerText(cell.column.columnDef, cell.column.id)}</dt>
                  <dd className="mt-0.5 break-words text-foreground">{renderCell(cell)}</dd>
                </div>
              ))}
            </dl>
          )}
          {actionCells.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3" onClick={(e) => e.stopPropagation()}>
              {actionCells.map((cell) => (
                <React.Fragment key={cell.id}>{renderCell(cell)}</React.Fragment>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface DataTableProps<TData extends Record<string, any>> {
  columns: ColumnDef<TData, any>[];
  data: TData[];
  isLoading?: boolean;
  pageSize?: number;
  /** Choices for the rows-per-page selector. */
  pageSizeOptions?: number[];
  /** Controlled rows-per-page. When provided, the parent owns the page size. */
  onPageSizeChange?: (size: number) => void;
  total?: number;
  page?: number;
  onPageChange?: (page: number) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  onSearch?: (query: string) => void;
  exportable?: boolean;
  onExport?: () => void;
  selectable?: boolean;
  onSelectionChange?: (rows: TData[]) => void;
  onRowClick?: (row: TData) => void;
  /** Extra classes per row, for example the selected state. */
  getRowClassName?: (row: TData) => string | undefined;
  /** Custom card content for small screens. Without it, each row shows label/value pairs. */
  renderMobileCard?: (row: TData) => React.ReactNode;
  /** Noun used in the footer, for example "users". */
  itemLabel?: string;
  emptyMessage?: string;
  emptyDescription?: string;
  toolbar?: React.ReactNode;
  /** When true the table shows a recoverable error state instead of "no data". */
  isError?: boolean;
  /** Retry handler for the error state (renders a Try again button when provided). */
  onRetry?: () => void;
  errorTitle?: string;
  errorMessage?: string;
}

export function DataTable<TData extends Record<string, any>>({
  columns,
  data,
  isLoading,
  pageSize = 20,
  pageSizeOptions = DEFAULT_PAGE_SIZES,
  onPageSizeChange,
  total,
  page: externalPage,
  onPageChange,
  searchable,
  searchPlaceholder = 'Search...',
  onSearch,
  exportable,
  onExport,
  onRowClick,
  getRowClassName,
  renderMobileCard,
  selectable,
  onSelectionChange,
  itemLabel = 'results',
  emptyMessage = 'No data found',
  emptyDescription,
  toolbar,
  isError,
  onRetry,
  errorTitle = 'Could not load this data',
  errorMessage = 'Something went wrong while loading this data.',
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState({});
  const [internalPage, setInternalPage] = useState(0);
  const [internalSize, setInternalSize] = useState(pageSize);
  const [searchText, setSearchText] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;

  useEffect(() => {
    setInternalSize(pageSize);
  }, [pageSize]);

  // Debounce remote search so typing does not fire one request per keystroke.
  const handleSearchChange = (value: string, immediate = false) => {
    setSearchText(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!onSearchRef.current) return;
    if (immediate) {
      onSearchRef.current(value);
      return;
    }
    searchTimer.current = setTimeout(() => onSearchRef.current?.(value), 350);
  };

  useEffect(() => () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
  }, []);

  const size = onPageSizeChange ? pageSize : internalSize;
  const page = externalPage ?? internalPage + 1;
  const pagination = useMemo(() => ({ pageIndex: page - 1, pageSize: size }), [page, size]);

  const allColumns = useMemo<ColumnDef<TData, any>[]>(() => {
    if (!selectable) return columns;
    return [
      {
        id: 'select',
        header: ({ table }: any) => (
          <input
            type="checkbox"
            className="h-4 w-4 rounded border border-input accent-primary"
            checked={table.getIsAllPageRowsSelected()}
            onChange={table.getToggleAllPageRowsSelectedHandler()}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          />
        ),
        cell: ({ row }: any) => (
          <input
            type="checkbox"
            className="h-4 w-4 rounded border border-input accent-primary"
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          />
        ),
        enableSorting: false,
      } as ColumnDef<TData, any>,
      ...columns,
    ];
  }, [columns, selectable]);

  const table = useReactTable({
    data,
    columns: allColumns,
    state: { sorting, columnFilters, columnVisibility, rowSelection, pagination },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    manualPagination: !!onPageChange,
    // Server-paged tables only hold the current page, so sorting them would reorder that page alone.
    enableSorting: !onPageChange,
    pageCount: total !== undefined ? Math.max(1, Math.ceil(total / size)) : undefined,
  });

  const handlePageChange = (next: number) => {
    if (onPageChange) {
      onPageChange(next);
    } else {
      setInternalPage(next - 1);
      table.setPageIndex(next - 1);
    }
  };

  const handleSizeChange = (next: number) => {
    if (onPageSizeChange) onPageSizeChange(next);
    else setInternalSize(next);
    if (onPageChange) onPageChange(1);
    else {
      setInternalPage(0);
      table.setPageIndex(0);
    }
  };

  useEffect(() => {
    if (selectable && onSelectionChange) {
      onSelectionChange(table.getSelectedRowModel().rows.map((r: any) => r.original));
    }
  }, [rowSelection, selectable]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = table.getRowModel().rows;
  const knownTotal = total ?? (onPageChange ? undefined : data.length);
  const totalPages = knownTotal !== undefined
    ? Math.max(1, Math.ceil(knownTotal / size))
    : page + (data.length >= size ? 1 : 0);
  const from = knownTotal === 0 || rows.length === 0 ? 0 : (page - 1) * size + 1;
  const to = knownTotal !== undefined ? Math.min(page * size, knownTotal) : (page - 1) * size + rows.length;
  const sizeChoices = pageSizeOptions.includes(size) ? pageSizeOptions : [...pageSizeOptions, size].sort((a, b) => a - b);
  const showToolbar = searchable || !!toolbar || exportable;

  const stateBlock = isError ? (
    <EmptyState
      icon={<AlertTriangle className="h-6 w-6 text-destructive" />}
      title={errorTitle}
      description={errorMessage}
      action={onRetry ? <Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} onClick={onRetry}>Try again</Button> : undefined}
    />
  ) : !isLoading && rows.length === 0 ? (
    <EmptyState
      icon={<Inbox className="h-6 w-6 text-muted-foreground" />}
      title={emptyMessage}
      description={emptyDescription}
    />
  ) : null;

  const skeletonRows = Array.from({ length: 5 }).map((_, i) => (
    <tr key={`skeleton-${i}`}>
      {allColumns.map((_, j) => (
        <td key={j} className="px-4 py-3">
          <Skeleton className={cn('h-4', j === 0 ? 'w-24' : 'w-full max-w-[9rem]')} />
        </td>
      ))}
    </tr>
  ));

  return (
    <div className="space-y-4">
      {showToolbar && (
        <ToolbarCard>
          {searchable && (
            <Input
              placeholder={searchPlaceholder}
              value={searchText}
              onChange={(e) => handleSearchChange(e.target.value)}
              onClear={() => handleSearchChange('', true)}
              clearable
              icon={<Search className="h-4 w-4" />}
              size="md"
              className="w-full md:max-w-sm"
            />
          )}
          {toolbar}
          {exportable && (
            <div className="sm:ml-auto">
              <Button variant="outline" size="sm" icon={<Download className="h-4 w-4" />} onClick={onExport}>
                Export
              </Button>
            </div>
          )}
        </ToolbarCard>
      )}

      {/* Desktop and tablet table */}
      <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-card md:block">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-sm">
            <thead className="bg-muted/50">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id} className="text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {headerGroup.headers.map((header) => (
                    <th
                      key={header.id}
                      scope="col"
                      onClick={header.column.getToggleSortingHandler()}
                      className={cn(
                        'px-4 py-3',
                        header.column.getCanSort() && 'cursor-pointer select-none hover:text-foreground',
                        header.column.columnDef.meta?.className,
                      )}
                    >
                      <div className="flex items-center gap-1">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {header.column.getCanSort() && (
                          <span className="text-muted-foreground/60">
                            {header.column.getIsSorted() === 'asc' ? <ChevronUp className="h-3 w-3" /> :
                              header.column.getIsSorted() === 'desc' ? <ChevronDown className="h-3 w-3" /> :
                                <ChevronsUpDown className="h-3 w-3" />}
                          </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? skeletonRows : rows.map((row) => (
                <tr
                  key={row.id}
                  tabIndex={onRowClick ? 0 : undefined}
                  className={cn(
                    'transition-colors hover:bg-soft-green/60',
                    onRowClick && 'cursor-pointer focus-visible:bg-soft-green/60 focus-visible:outline-none',
                    getRowClassName?.(row.original),
                  )}
                  onClick={() => onRowClick?.(row.original)}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onRowClick(row.original);
                          }
                        }
                      : undefined
                  }
                >
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={cn('px-4 py-3 text-foreground whitespace-nowrap', cell.column.columnDef.meta?.className)}
                    >
                      {renderCell(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!isLoading && stateBlock && <div className="border-t border-border">{stateBlock}</div>}
      </div>

      {/* Mobile card list */}
      <div className="space-y-3 md:hidden">
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)
        ) : rows.length === 0 ? (
          stateBlock && <div className="rounded-xl border border-border bg-card shadow-card">{stateBlock}</div>
        ) : (
          rows.map((row) => (
            <MobileRowCard
              key={row.id}
              row={row}
              onRowClick={onRowClick}
              rowClassName={getRowClassName?.(row.original)}
              custom={renderMobileCard}
            />
          ))
        )}
      </div>

      {/* Footer: count, rows per page, pagination */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {knownTotal === 0 ? `No ${itemLabel}` : (
            <>
              Showing <span className="font-medium text-foreground">{from}–{to}</span>
              {knownTotal !== undefined && (
                <> of <span className="font-medium text-foreground">{knownTotal.toLocaleString()}</span></>
              )}{' '}
              {itemLabel}
            </>
          )}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
          <div className="w-36">
            <Select
              size="sm"
              aria-label="Rows per page"
              value={String(size)}
              onChange={(e) => handleSizeChange(Number(e.target.value))}
              options={sizeChoices.map((n) => ({ value: String(n), label: `${n} per page` }))}
            />
          </div>
          {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onPageChange={handlePageChange} />}
        </div>
      </div>
    </div>
  );
}
