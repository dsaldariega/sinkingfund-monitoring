"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Inbox, Search } from "lucide-react";
import type { DataTableProps } from "@/lib/types";

export type { DataTableColumn } from "@/lib/types";

const PAGE_SIZES = [10, 30, 50, 100];

const getResponsivePageSize = () => {
  if (typeof window === "undefined") return 50;
  if (window.matchMedia("(max-width: 767px)").matches) return 10;
  if (window.matchMedia("(max-width: 1023px)").matches) return 30;
  return 50;
};

export default function DataTable<T>({
  data,
  columns,
  tableClassName = "w-full min-w-175 table-auto text-left text-sm",
  thClassName = "border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600",
  tdClassName = "border-b border-slate-100 px-5 py-3.5 align-middle text-sm text-slate-700",
  loading = false,
  loadingMessage = "",
  emptyMessage = "No data available.",
  tbodyClassName = "divide-y divide-slate-100",
  emptyContent,
  loadingRow,
  loadingContent,
  getRowKey,
  pageSize,
  footerContent,
  showPagination = true,
  fillHeight = false,
  mobileColumns,
}: DataTableProps<T>) {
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

  useEffect(() => {
    if (typeof pageSize === "number") {
      setSelectedPageSize(pageSize);
      return;
    }
    if (hasManualPageSize) return;

    const syncPageSize = () => {
      setSelectedPageSize(getResponsivePageSize());
      setPage(1);
    };

    syncPageSize();

    const mobileQuery = window.matchMedia("(max-width: 767px)");
    const tabletQuery = window.matchMedia(
      "(min-width: 768px) and (max-width: 1023px)",
    );

    mobileQuery.addEventListener("change", syncPageSize);
    tabletQuery.addEventListener("change", syncPageSize);
    return () => {
      mobileQuery.removeEventListener("change", syncPageSize);
      tabletQuery.removeEventListener("change", syncPageSize);
    };
  }, [pageSize, hasManualPageSize]);

  // IndexedDB reads usually finish quickly. Delay the skeleton briefly so fast
  // local reads do not cause a distracting flash during normal interaction.
  useEffect(() => {
    if (!loading) {
      setLoadingVisible(false);
      return;
    }
    const timeout = window.setTimeout(() => setLoadingVisible(true), 180);
    return () => window.clearTimeout(timeout);
  }, [loading]);

  const filteredData = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    if (!query) return data;
    return data.filter((row) => {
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
  }, [data, searchQuery]);

  const effectiveEmptyContent = searchQuery.trim() ? undefined : emptyContent;
  const effectivePageSize = Math.max(1, selectedPageSize);
  const totalPages = Math.max(
    1,
    Math.ceil(filteredData.length / effectivePageSize),
  );
  const safePage = Math.min(Math.max(1, page), totalPages);

  const paginatedData = useMemo(
    () =>
      filteredData.slice(
        (safePage - 1) * effectivePageSize,
        safePage * effectivePageSize,
      ),
    [filteredData, effectivePageSize, safePage],
  );

  const firstItem =
    filteredData.length === 0 ? 0 : (safePage - 1) * effectivePageSize + 1;
  const lastItem = Math.min(safePage * effectivePageSize, filteredData.length);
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
      className={`w-full min-w-0 ${fillHeight ? "flex min-h-0 flex-1 flex-col" : ""}`}
    >
      <div className="flex min-w-0 shrink-0 flex-col items-stretch gap-2 border-b border-slate-100 bg-white py-3 sm:flex-row sm:items-center">
        <div className="relative w-full min-w-0 flex-1">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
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
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3 pl-9 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
          />
        </div>
        {searchQuery.trim() && (
          <span
            className="shrink-0 self-end text-xs text-slate-500 sm:self-auto sm:pl-1"
            aria-live="polite"
          >
            {filteredData.length} result{filteredData.length === 1 ? "" : "s"}
          </span>
        )}
      </div>

      <div className="hidden lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        <div
          className={
            fillHeight
              ? "min-h-0 flex-1 overflow-auto overscroll-contain"
              : "h-100 overflow-auto overscroll-contain"
          }
        >
          <table
            className={`${tableClassName} relative border-separate border-spacing-0`}
            style={{ width: "100%" }}
          >
            <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-xs">
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    className={`${thClassName} ${column.headerClassName ?? ""}`}
                  >
                    <div>{column.header}</div>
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
                                        ? "h-3 w-1/4 animate-pulse rounded-full bg-slate-100"
                                        : "h-3 flex-1 animate-pulse rounded-full bg-slate-100"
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
              ) : filteredData.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className={`${tdClassName} h-85 text-center align-middle`}
                  >
                    {effectiveEmptyContent ?? (
                      <div className="flex min-h-75 flex-col items-center justify-center gap-2 py-8">
                        <Inbox
                          size={30}
                          className="text-slate-300"
                          aria-hidden="true"
                        />
                        <span className="text-sm font-medium text-slate-500">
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
                    className="transition-colors duration-150 hover:bg-slate-50/80"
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
        className={`lg:hidden ${fillHeight ? "min-h-0 flex-1 overflow-y-auto" : "max-h-[65vh] overflow-y-auto"}`}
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
                    className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <span className="block h-3 w-2/5 animate-pulse rounded-full bg-slate-100" />
                    {Array.from({ length: 3 }, (_, line) => (
                      <span
                        key={line}
                        className="block h-3 animate-pulse rounded-full bg-slate-100"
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
        ) : filteredData.length === 0 ? (
          <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
            {emptyContent ?? (
              <>
                <Inbox
                  size={28}
                  className="text-slate-300"
                  aria-hidden="true"
                />
                <span className="text-sm font-medium text-slate-500">
                  {searchQuery.trim()
                    ? "No matching records found."
                    : emptyMessage}
                </span>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3 p-3">
            {paginatedData.map((row, index) => (
              <article
                key={getRowKey(row)}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                {mobileVisibleColumns.map((column, columnIndex) => (
                  <div
                    key={column.key}
                    className={`flex min-w-0 items-start justify-between gap-3 px-3 py-3 has-[button]:flex-col has-[button]:items-stretch has-[button]:[&>span]:w-full has-[button]:[&>span]:max-w-none ${columnIndex === 0 ? "bg-slate-50/80" : ""} ${columnIndex > 0 ? "border-t border-slate-100" : ""}`}
                  >
                    <span className="w-[30%] max-w-28 shrink-0 pt-0.5 text-[11px] font-semibold tracking-wide text-slate-600 uppercase wrap-break-word">
                      {column.header}
                    </span>
                    <div
                      className={`flex min-w-0 flex-1 text-right text-sm text-slate-800 wrap-anywhere has-[button]:w-full has-[button]:flex-wrap has-[button]:justify-end has-[button]:gap-2 [&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal ${column.cellClassName ?? ""}`}
                    >
                      {column.render(
                        row,
                        (safePage - 1) * effectivePageSize + index,
                      )}
                    </div>
                  </div>
                ))}
              </article>
            ))}
          </div>
        )}
      </div>

      {footerContent && (
        <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 [&>*]:max-w-full [&>*]:min-w-0">
          {footerContent}
        </div>
      )}

      {!loading && showPagination && (
        <div className="flex min-w-0 shrink-0 flex-col gap-3 border-t border-slate-200 bg-white px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <p className="text-xs text-slate-500" aria-live="polite">
              Showing{" "}
              <span className="font-semibold text-slate-700">
                {firstItem}–{lastItem}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-slate-700">
                {filteredData.length}
              </span>
            </p>
            <div
              className="flex flex-wrap items-center gap-1"
              aria-label="Rows per page"
            >
              <span className="mr-1 text-xs text-slate-500">Rows:</span>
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
                      ? "min-h-11 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm"
                      : "min-h-11 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
                  }
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div
            className="flex min-w-0 flex-wrap items-center gap-1"
            role="navigation"
            aria-label="Table pagination"
          >
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={safePage === 1}
              className="inline-flex size-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft size={16} />
            </button>
            {visiblePageNumbers.map((pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                onClick={() => setPage(pageNumber)}
                aria-current={safePage === pageNumber ? "page" : undefined}
                className={
                  safePage === pageNumber
                    ? "inline-flex size-11 items-center justify-center rounded-lg bg-emerald-700 text-xs font-semibold text-white shadow-sm"
                    : "inline-flex size-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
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
              className="inline-flex size-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
