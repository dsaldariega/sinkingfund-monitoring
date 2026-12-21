"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Inbox, Search, X } from "lucide-react";
import { indexTableValues, tableMatcher } from "./table-search";
import type { DataTableProps } from "@/lib/types";
export type { DataTableColumn } from "@/lib/types";

const PAGE_SIZES = [10, 30, 50, 100];

const getResponsivePageSize = () => {
  if (typeof window === "undefined") return 50;
  if (window.matchMedia("(max-width: 1023px)").matches) return 10;
  return 50;
};

export default function DataTable<T>({
  data,
  columns,
  tableClassName = "w-full min-w-[920px] table-fixed text-left text-sm",
  thClassName = "border-b border-border bg-background px-4 py-3 text-xs font-semibold uppercase tracking-wide text-text-muted",
  tdClassName = "border-b border-border px-4 py-3.5 align-middle text-sm text-text-primary",
  loading = false,
  loadingMessage = "",
  emptyMessage = "No data available.",
  tbodyClassName = "divide-y divide-border",
  emptyContent,
  loadingRow,
  loadingContent,
  getRowKey,
  pageSize,
  footerContent,
  showPagination = true,
  fillHeight = false,
  mobileColumns,
  getSearchValues,
}: DataTableProps<T>) {
  const safeData = useMemo(() => (Array.isArray(data) ? data : []), [data]);
  const mobileVisibleColumns = mobileColumns?.length
    ? columns.filter((column) => mobileColumns.includes(column.key))
    : columns;
  const [hasManualPageSize, setHasManualPageSize] = useState(false);
  const [selectedPageSize, setSelectedPageSize] = useState<number>(() =>
    typeof pageSize === "number" ? pageSize : getResponsivePageSize(),
  );
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingVisible, setLoadingVisible] = useState(false);

  const tableViewportRef = useRef<HTMLDivElement>(null);
  const [computedColWidths, setComputedColWidths] = useState<number[]>([]);

  const columnSpecs = useMemo(
    () =>
      columns.map((column) => ({
        key: column.key,
        minWidth: column.minWidth ?? 112,
        weight: column.weight ?? 1,
      })),
    [columns],
  );

  useEffect(() => {
    const viewport = tableViewportRef.current;
    if (!viewport) return;

    const computeWidths = () => {
      const containerWidth = viewport.clientWidth;
      if (containerWidth <= 0 || columnSpecs.length === 0) return;

      const totalMin = columnSpecs.reduce((sum, col) => sum + col.minWidth, 0);
      if (containerWidth <= totalMin) {
        setComputedColWidths(columnSpecs.map((col) => col.minWidth));
        return;
      }

      const extraSpace = containerWidth - totalMin;
      const totalWeight =
        columnSpecs.reduce((sum, col) => sum + Math.max(0.25, col.weight), 0) ||
        1;

      // Floor allocated widths, then give the exact remaining pixels to the
      // final column. Independent rounding could exceed the viewport by 1-2px
      // and create an unnecessary horizontal scrollbar on desktop.
      const allocated = columnSpecs.map((col) =>
        Math.floor(
          col.minWidth +
            (extraSpace * Math.max(0.25, col.weight)) / totalWeight,
        ),
      );
      const used = allocated.reduce((sum, width) => sum + width, 0);
      allocated[allocated.length - 1] += containerWidth - used;
      setComputedColWidths((previous) =>
        previous.length === allocated.length &&
        previous.every((width, index) => width === allocated[index])
          ? previous
          : allocated,
      );
    };

    computeWidths();
    const observer = new ResizeObserver(computeWidths);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [columnSpecs]);

  const totalTableWidth = useMemo(() => {
    if (!computedColWidths.length) return undefined;
    return computedColWidths.reduce((sum, w) => sum + w, 0);
  }, [computedColWidths]);

  useEffect(() => {
    if (typeof pageSize === "number" || hasManualPageSize) return;

    const syncPageSize = () => {
      setSelectedPageSize(getResponsivePageSize());
      setPage(1);
    };

    const initialSync = window.setTimeout(syncPageSize, 0);
    const compactQuery = window.matchMedia("(max-width: 1023px)");
    compactQuery.addEventListener("change", syncPageSize);
    return () => {
      window.clearTimeout(initialSync);
      compactQuery.removeEventListener("change", syncPageSize);
    };
  }, [pageSize, hasManualPageSize]);

  useEffect(() => {
    if (!loading) {
      const timeout = window.setTimeout(() => setLoadingVisible(false), 0);
      return () => window.clearTimeout(timeout);
    }
    const timeout = window.setTimeout(() => setLoadingVisible(true), 180);
    return () => window.clearTimeout(timeout);
  }, [loading]);

  // Format the rows once per data set while search is active, not per keypress.
  const searching = Boolean(searchQuery.trim());
  const searchIndex = useMemo(
    () =>
      searching && getSearchValues
        ? safeData.map((row) => indexTableValues(getSearchValues(row)))
        : null,
    [safeData, getSearchValues, searching],
  );

  const filteredData = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    if (!query) return safeData;
    if (searchIndex) {
      const matches = tableMatcher(query);
      return safeData.filter((_, index) => matches(searchIndex[index]));
    }
    // Preserve existing search for tables without an explicit field list.
    return safeData.filter((row) => {
      try {
        return JSON.stringify(row).toLocaleLowerCase().includes(query);
      } catch {
        return Object.values(row as unknown as Record<string, unknown>).some(
          (value) =>
            String(value ?? "")
              .toLocaleLowerCase()
              .includes(query),
        );
      }
    });
  }, [safeData, searchQuery, searchIndex]);

  const rows = useMemo(
    () => (Array.isArray(filteredData) ? filteredData : []),
    [filteredData],
  );
  const effectiveEmptyContent = searchQuery.trim() ? undefined : emptyContent;
  const effectivePageSize = Math.max(
    1,
    typeof pageSize === "number" ? pageSize : selectedPageSize,
  );
  const totalPages = Math.max(1, Math.ceil(rows.length / effectivePageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  const paginatedData = useMemo(
    () =>
      rows.slice(
        (safePage - 1) * effectivePageSize,
        safePage * effectivePageSize,
      ),
    [rows, effectivePageSize, safePage],
  );

  const firstItem =
    rows.length === 0 ? 0 : (safePage - 1) * effectivePageSize + 1;
  const lastItem = Math.min(safePage * effectivePageSize, rows.length);
  const visiblePageNumbers = useMemo(() => {
    const start = Math.max(0, safePage - 3);
    const end = Math.min(totalPages, safePage + 2);
    return Array.from({ length: totalPages }, (_, index) => index + 1).slice(
      start,
      end,
    );
  }, [safePage, totalPages]);

  return (
    <div
      className={`sfm-table w-full min-w-0 ${
        fillHeight
          ? "flex min-h-0 flex-1 flex-col"
          : "overflow-hidden rounded-xl border border-border/80 bg-surface"
      }`}
    >
      <div
        className={`flex min-w-0 shrink-0 items-center justify-between gap-2 ${
          fillHeight
            ? "pb-3"
            : "border-b border-border/80 bg-background/50 px-3 py-2 sm:px-4"
        }`}
      >
        <div className="relative min-w-0 flex-1">
          <Search
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Search all columns..."
            aria-label="Search table"
            className="h-9 w-full rounded-lg border border-border bg-surface pr-8 pl-8.5 text-sm text-text-primary shadow-2xs outline-none transition placeholder:text-text-muted focus:border-primary focus:ring-2 focus:ring-primary/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setPage(1);
              }}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-text-muted transition hover:bg-border/70 hover:text-text-muted"
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </div>
        {searchQuery.trim() && (
          <span
            className="shrink-0 rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary"
            aria-live="polite"
          >
            {rows.length} match{rows.length === 1 ? "" : "es"}
          </span>
        )}
      </div>

      <div className="hidden lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        <div
          ref={tableViewportRef}
          className={
            fillHeight
              ? "min-h-0 flex-1 overflow-auto overscroll-contain rounded-t-xl border-t border-x border-border/80"
              : "h-100 overflow-auto overscroll-contain"
          }
        >
          <table
            className={`${tableClassName} relative border-separate border-spacing-0`}
            style={{
              width: totalTableWidth ? `${totalTableWidth}px` : "100%",
              minWidth: "100%",
              tableLayout: "fixed",
            }}
          >
            <colgroup>
              {columns.map((column, idx) => (
                <col
                  key={column.key}
                  style={
                    computedColWidths[idx]
                      ? { width: `${computedColWidths[idx]}px` }
                      : undefined
                  }
                />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-10 bg-background/95 backdrop-blur-xs">
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    className={`${thClassName} ${column.headerClassName ?? ""}`}
                  >
                    <div className="min-w-0">{column.header}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={tbodyClassName}>
              {loading ? (
                loadingVisible ? (
                  (loadingRow ?? (
                    <tr>
                      <td
                        colSpan={columns.length}
                        className={`${tdClassName} h-85 align-middle`}
                      >
                        {loadingContent ?? (
                          <div
                            className="space-y-4 px-3 py-8"
                            role="status"
                            aria-label={loadingMessage || "Loading records"}
                          >
                            {Array.from({ length: 5 }, (_, row) => (
                              <div
                                key={row}
                                className="flex items-center gap-4"
                              >
                                {columns.map((column, columnIndex) => (
                                  <span
                                    key={column.key}
                                    className={
                                      columnIndex === 0
                                        ? "h-3 w-1/4 animate-pulse rounded-full bg-background"
                                        : "h-3 flex-1 animate-pulse rounded-full bg-background"
                                    }
                                  />
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={columns.length} className="h-85" />
                  </tr>
                )
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className={`${tdClassName} h-85 text-center align-middle`}
                  >
                    {effectiveEmptyContent ?? (
                      <div className="flex min-h-75 flex-col items-center justify-center gap-2 py-8">
                        <Inbox
                          size={30}
                          className="text-border"
                          aria-hidden="true"
                        />
                        <span className="text-sm font-medium text-text-muted">
                          {searchQuery.trim()
                            ? "No matching records found."
                            : emptyMessage}
                        </span>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedData.map((row, index) => (
                  <tr
                    key={getRowKey(row)}
                    className="transition-colors duration-150 hover:bg-background/80"
                  >
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={`${tdClassName} ${column.cellClassName ?? ""}`}
                      >
                        <div className="min-w-0 wrap-anywhere">
                          {column.render(
                            row,
                            (safePage - 1) * effectivePageSize + index,
                          )}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div
        className={`lg:hidden overflow-y-auto overscroll-contain ${fillHeight ? "max-h-104 sm:max-h-128" : "max-h-88 sm:max-h-112"}`}
      >
        {loading ? (
          loadingVisible ? (
            (loadingContent ?? (
              <div
                className="space-y-3 p-3"
                role="status"
                aria-label={loadingMessage || "Loading records"}
              >
                {Array.from({ length: 3 }, (_, row) => (
                  <div
                    key={row}
                    className="space-y-3 rounded-xl border border-border bg-surface p-4"
                  >
                    <span className="block h-3 w-2/5 animate-pulse rounded-full bg-background" />
                    {Array.from({ length: 3 }, (_, line) => (
                      <span
                        key={line}
                        className="block h-3 animate-pulse rounded-full bg-background"
                        style={{ width: ["88%", "75%", "62%"][line] }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            ))
          ) : (
            <div className="min-h-40" aria-hidden="true" />
          )
        ) : rows.length === 0 ? (
          <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
            {effectiveEmptyContent ?? (
              <>
                <Inbox
                  size={28}
                  className="text-border"
                  aria-hidden="true"
                />
                <span className="text-sm font-medium text-text-muted">
                  {searchQuery.trim()
                    ? "No matching records found."
                    : emptyMessage}
                </span>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 p-3">
            {paginatedData.map((row, index) => {
              const renderedCells = mobileVisibleColumns.map((column) => ({
                column,
                content: column.render(
                  row,
                  (safePage - 1) * effectivePageSize + index,
                ),
              }));
              const primaryCell = renderedCells[0];
              const detailCells = renderedCells.slice(1);
              const hasOddDetails = detailCells.length % 2 === 1;

              return (
                <article
                  key={getRowKey(row)}
                  className="overflow-hidden rounded-xl border border-border bg-surface shadow-2xs"
                >
                  {primaryCell && (
                    <div className="flex items-center justify-between gap-3 border-b border-border/80 bg-background/80 px-3.5 py-2">
                      <span className="shrink-0 text-[10px] font-bold tracking-wider text-text-muted uppercase">
                        {primaryCell.column.header}
                      </span>
                      <div
                        className={`min-w-0 flex-1 text-right text-sm font-bold text-text-primary wrap-anywhere [&>div]:flex [&>div]:flex-col [&>div]:items-end [&>div]:gap-0.5 ${primaryCell.column.cellClassName ?? ""}`}
                      >
                        {primaryCell.content}
                      </div>
                    </div>
                  )}

                  {detailCells.length > 0 && (
                    <dl className="grid grid-cols-1 divide-y divide-border px-3.5 py-1 sm:grid-cols-2 sm:divide-y-0 sm:gap-x-3 sm:gap-y-2 sm:py-2.5">
                      {detailCells.map(({ column, content }, detailIndex) => {
                        const isLastOddItem =
                          hasOddDetails &&
                          detailIndex === detailCells.length - 1;
                        return (
                          <div
                            key={column.key}
                            data-field={column.key}
                            className={`flex items-center justify-between gap-2 py-2 sm:rounded-lg sm:bg-background/60 sm:px-3 sm:py-2 ${
                              isLastOddItem
                                ? "sm:col-span-2 sm:flex-row sm:items-center sm:justify-between"
                                : "sm:flex-col sm:items-start sm:justify-start sm:gap-1"
                            }`}
                          >
                            <dt className="sfm-card-label shrink-0 text-[10px] font-bold tracking-wider text-text-muted uppercase">
                              {column.header}
                            </dt>
                            <dd
                              className={`flex min-w-0 items-center justify-end gap-2 text-right text-xs font-medium text-text-primary wrap-anywhere ${
                                isLastOddItem
                                  ? "sm:w-auto sm:text-right"
                                  : "sm:w-full sm:justify-between sm:text-left sm:text-sm"
                              } [&_button]:min-h-9 [&_button]:shrink-0 ${column.cellClassName ?? ""}`}
                            >
                              {content}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {footerContent && (
        <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 border-t border-border bg-background/60 *:max-w-full *:min-w-0">
          {footerContent}
        </div>
      )}

      {!loading && showPagination && (
        <div className="sfm-table-footer flex min-w-0 shrink-0 flex-col gap-2 border-t border-border/90 bg-background/40 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 sm:justify-start sm:gap-3">
            <p className="text-xs text-text-muted" aria-live="polite">
              <span className="font-semibold text-text-primary">
                {firstItem}–{lastItem}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-text-primary">
                {rows.length}
              </span>
            </p>
            <div className="flex items-center gap-1" aria-label="Rows per page">
              <span className="mr-0.5 text-[11px] font-medium text-text-muted">
                Rows
              </span>
              {PAGE_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setHasManualPageSize(true);
                    setSelectedPageSize(size);
                    setPage(1);
                  }}
                  aria-pressed={effectivePageSize === size}
                  className={
                    effectivePageSize === size
                      ? "h-8 rounded-md bg-primary px-2 text-xs font-semibold text-primary-foreground shadow-2xs ring-1 ring-inset ring-primary/30"
                      : "h-8 rounded-md border border-border bg-surface px-2 text-xs font-medium text-text-muted transition hover:border-border hover:bg-background"
                  }
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div
            className="flex min-w-0 items-center justify-end gap-1"
            role="navigation"
            aria-label="Table pagination"
          >
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={safePage === 1}
              className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-surface text-text-muted transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft size={15} />
            </button>
            {visiblePageNumbers.map((pageNumber) => (
              <button
                key={pageNumber}
                data-page-distance={Math.abs(pageNumber - safePage)}
                type="button"
                onClick={() => setPage(pageNumber)}
                aria-current={safePage === pageNumber ? "page" : undefined}
                className={
                  safePage === pageNumber
                    ? "inline-flex size-8 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground shadow-2xs ring-1 ring-inset ring-primary/30"
                    : "inline-flex size-8 items-center justify-center rounded-md border border-border bg-surface text-xs font-medium text-text-muted transition hover:bg-background"
                }
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
              disabled={safePage === totalPages}
              className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-surface text-text-muted transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
