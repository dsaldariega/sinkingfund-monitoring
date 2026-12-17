"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ChevronDown,
  FlaskConical,
  MoreHorizontal,
  Plus,
  Settings2,
  type LucideIcon,
} from "lucide-react";
import TailwindDropdown from "@/components/ui/TailwindDropdown";
import type { WorkspaceRecord, FiscalYearRecord } from "@/lib/db/indexed-db";
import type { Section } from "@/lib/types";

export type NavTabItem = {
  id: Section;
  label: string;
  icon: LucideIcon;
  path: string;
};

type HeaderProps = {
  isSampleWorkspace: boolean;
  workspaces: WorkspaceRecord[];
  workspaceId: string;
  workspace: WorkspaceRecord | undefined;
  years: FiscalYearRecord[];
  activeSection: Section;
  tabs: NavTabItem[];
  fiscalYearLabel: (fiscalYear: FiscalYearRecord) => string;
  onNavigate: (next: Section) => void;
  onOpenNewGroup: () => void;
  onSelectWorkspace: (nextId: string) => void;
};

export default function Header({
  isSampleWorkspace,
  workspaces,
  workspaceId,
  workspace,
  years,
  activeSection,
  tabs,
  fiscalYearLabel,
  onNavigate,
  onOpenNewGroup,
  onSelectWorkspace,
}: HeaderProps) {
  const navigationRef = useRef<HTMLElement>(null);
  const navigationMeasureRef = useRef<HTMLDivElement>(null);
  const desktopMoreRef = useRef<HTMLDetailsElement>(null);
  const desktopMoreCloseTimeoutRef = useRef<number | null>(null);
  const [closingDesktopMore, setClosingDesktopMore] = useState(false);
  const [visibleNavigationCount, setVisibleNavigationCount] = useState(
    tabs.length,
  );

  const dismissDesktopMore = useCallback((immediate = false) => {
    const details = desktopMoreRef.current;
    if (!details || !details.open) return;

    if (desktopMoreCloseTimeoutRef.current !== null) {
      window.clearTimeout(desktopMoreCloseTimeoutRef.current);
      desktopMoreCloseTimeoutRef.current = null;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (immediate || prefersReducedMotion) {
      setClosingDesktopMore(false);
      details.open = false;
      return;
    }

    setClosingDesktopMore(true);
    desktopMoreCloseTimeoutRef.current = window.setTimeout(() => {
      desktopMoreCloseTimeoutRef.current = null;
      setClosingDesktopMore(false);
      if (desktopMoreRef.current) {
        desktopMoreRef.current.open = false;
      }
    }, 160);
  }, []);

  useEffect(() => {
    return () => {
      if (desktopMoreCloseTimeoutRef.current !== null) {
        window.clearTimeout(desktopMoreCloseTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const details = desktopMoreRef.current;
      if (!details || !details.open) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!details.contains(target)) {
        dismissDesktopMore();
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && desktopMoreRef.current?.open) {
        dismissDesktopMore();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [dismissDesktopMore]);

  useLayoutEffect(() => {
    const container = navigationRef.current;
    const measurement = navigationMeasureRef.current;
    if (!container || !measurement || !workspace) return;

    const updateVisibleItems = () => {
      const availableWidth = container.clientWidth;
      const measuredItems = Array.from(
        measurement.querySelectorAll<HTMLElement>("[data-nav-measure]"),
      );
      const moreElement = measurement.querySelector<HTMLElement>(
        "[data-nav-more-measure]",
      );
      if (!measuredItems.length || !moreElement || availableWidth <= 0) return;

      const gap = 4;
      const widths = measuredItems.map(
        (item) => item.getBoundingClientRect().width,
      );
      const allItemsWidth =
        widths.reduce((total, width) => total + width, 0) +
        gap * (widths.length - 1);

      if (allItemsWidth <= availableWidth) {
        setVisibleNavigationCount(widths.length);
        return;
      }

      const moreWidth = moreElement.getBoundingClientRect().width;
      let usedWidth = moreWidth + gap;
      let count = 0;
      for (const width of widths) {
        const nextWidth = width + (count > 0 ? gap : 0);
        if (usedWidth + nextWidth > availableWidth) break;
        usedWidth += nextWidth;
        count += 1;
      }
      setVisibleNavigationCount(count);
    };

    updateVisibleItems();
    const observer = new ResizeObserver(updateVisibleItems);
    observer.observe(container);
    observer.observe(measurement);
    return () => observer.disconnect();
  }, [workspace, activeSection]);

  const handleNavigate = (next: Section) => {
    dismissDesktopMore(true);
    onNavigate(next);
  };

  const navButton = (tab: NavTabItem, responsiveClass = "") => {
    const Icon = tab.icon;
    const active = activeSection === tab.id;
    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => handleNavigate(tab.id)}
        aria-current={active ? "page" : undefined}
        className={
          "group inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 px-2 py-3 text-xs font-medium transition-colors sm:gap-2 sm:px-3.5 sm:py-3.5 sm:text-sm " +
          responsiveClass +
          (active
            ? "border-emerald-600 text-emerald-700"
            : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800")
        }
      >
        <Icon
          size={15}
          className={
            "shrink-0 sm:size-4 " +
            (active
              ? "text-emerald-600"
              : "text-slate-400 group-hover:text-slate-600")
          }
        />
        <span>{tab.label}</span>
      </button>
    );
  };

  const navigationOrder: Section[] = [
    "dashboard",
    "contributions",
    "loans",
    "distribution",
    "members",
    "audit",
  ];
  const navigationTabs = navigationOrder
    .map((id) => tabs.find((tab) => tab.id === id))
    .filter((tab): tab is NavTabItem => Boolean(tab));
  const items = navigationTabs.map((tab) => ({ id: tab.id, tab }));
  const visibleItems = items.slice(0, visibleNavigationCount);
  const overflowItems = items.slice(visibleNavigationCount);
  const moreActive = overflowItems.some((item) => item.id === activeSection);

  return (
    <header className="sticky top-0 z-40 overflow-x-clip border-b border-slate-200/80 bg-white/95 shadow-[0_1px_5px_rgba(15,23,42,.035)] backdrop-blur-xl">
      <div className="mx-auto w-full max-w-360 px-3 sm:px-4 lg:px-6 xl:px-8">
        <div className="flex min-w-0 flex-row flex-nowrap items-center justify-between gap-2 py-2 sm:py-3 lg:gap-4 xl:gap-6">
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <div className="relative size-9 shrink-0 overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm sm:size-10">
              <Image
                src="/sf-logo.svg"
                alt="Sinking Fund Monitoring"
                width={40}
                height={40}
                priority
                className="block size-full object-cover"
              />
            </div>
            {!workspace ? (
              <div className="min-w-0">
                <h1 className="min-w-0 whitespace-nowrap text-base font-bold leading-5 tracking-tight text-slate-900 sm:text-lg">
                  Sinking Fund Monitoring
                </h1>
              </div>
            ) : (
              <div className="hidden min-w-0 xl:block">
                <div className="flex items-center gap-2">
                  <h1 className="min-w-0 whitespace-nowrap text-lg font-bold leading-5 tracking-tight text-slate-900">
                    Sinking Fund Monitoring
                  </h1>
                  <span className="inline-flex shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                    GROUP FUND MANAGER
                  </span>
                  {isSampleWorkspace && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      <FlaskConical size={11} aria-hidden="true" /> SAMPLE
                    </span>
                  )}
                </div>
                <p className="whitespace-nowrap text-xs text-slate-500">
                  Group Fund Management · Philippine Peso (₱ PHP) Only
                </p>
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-nowrap items-center justify-end gap-1.5 sm:gap-2">
            {workspaces.some((item) => !item.isArchived) && (
              <div className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-0.5 sm:p-1 md:flex-1 xl:flex-none">
                <TailwindDropdown
                  ariaLabel="Sinking Fund Group"
                  value={workspaceId}
                  onChange={onSelectWorkspace}
                  options={workspaces
                    .filter((item) => !item.isArchived)
                    .map((item) => ({
                      value: item.id,
                      label: item.isSample
                        ? "SAMPLE · " + item.name
                        : item.name,
                    }))}
                  className="min-w-0 flex-1 md:w-36 lg:w-auto lg:flex-1 xl:w-56 xl:flex-none"
                />
                <button
                  type="button"
                  aria-label="New Group"
                  onClick={onOpenNewGroup}
                  className="inline-flex size-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 md:h-9 md:w-auto md:px-2.5 lg:px-3"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span className="hidden md:inline">New Group</span>
                </button>
              </div>
            )}

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {workspace && years.length > 0 && (
                <div className="flex shrink-0 items-center">
                  {(() => {
                    const activeYear = years.find(
                      (item) => item.status === "active",
                    );
                    if (!activeYear) {
                      return (
                        <div className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-600 md:px-2.5 md:text-xs lg:px-3">
                          <span className="md:hidden">No FY</span>
                          <span className="hidden md:inline">
                            No current fiscal year
                          </span>
                        </div>
                      );
                    }

                    const fullLabel = fiscalYearLabel(activeYear);
                    const shortLabel = fullLabel
                      .replace(/^FY\s*20(\d{2})$/i, "FY$1")
                      .replace(/\s+/g, "");

                    return (
                      <div className="inline-flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-800 md:gap-1.5 md:px-2.5 md:text-xs lg:px-3">
                        <span className="size-1.5 animate-pulse rounded-full bg-emerald-500 md:size-2" />
                        <span className="md:hidden">{shortLabel}</span>
                        <span className="hidden md:inline">
                          {fullLabel} · Active
                        </span>
                      </div>
                    );
                  })()}
                </div>
              )}

              {workspace && (
                <>
                  <button
                    type="button"
                    onClick={() => handleNavigate("demo-space")}
                    aria-label="Demo Space"
                    className="inline-flex size-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 md:w-auto md:px-2.5 lg:gap-2 lg:px-3 lg:text-sm"
                  >
                    <FlaskConical
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-amber-600"
                    />
                    <span className="hidden md:inline">Demo Space</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate("settings")}
                    aria-label="Settings"
                    className="inline-flex size-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 md:w-auto md:px-2.5 md:text-xs lg:px-4 lg:text-sm"
                  >
                    <Settings2
                      size={18}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span className="hidden md:inline">Settings</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <nav
          ref={navigationRef}
          aria-label="Main navigation"
          className="-mb-px relative flex w-full min-w-0 items-center justify-between gap-1 overflow-visible"
        >
          {workspace ? (
            <>
              {visibleItems.map((item) => navButton(item.tab))}
              {overflowItems.length > 0 && (
                <details
                  ref={desktopMoreRef}
                  data-closing={closingDesktopMore ? "true" : "false"}
                  onToggle={(event) => {
                    if (!event.currentTarget.open) {
                      setClosingDesktopMore(false);
                    }
                  }}
                  className="group relative shrink-0"
                >
                  <summary
                    onClick={(event) => {
                      if (closingDesktopMore) {
                        event.preventDefault();
                        if (desktopMoreCloseTimeoutRef.current !== null) {
                          window.clearTimeout(
                            desktopMoreCloseTimeoutRef.current,
                          );
                          desktopMoreCloseTimeoutRef.current = null;
                        }
                        setClosingDesktopMore(false);
                      }
                    }}
                    className={
                      "inline-flex min-h-11 list-none cursor-pointer items-center gap-2 border-b-2 px-3 py-3.5 text-sm font-medium transition-colors [&::-webkit-details-marker]:hidden " +
                      (moreActive
                        ? "border-emerald-600 text-emerald-700"
                        : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800")
                    }
                  >
                    <MoreHorizontal size={16} className="text-slate-400" />
                    More
                    <ChevronDown
                      size={14}
                      className="text-slate-400 transition-transform group-open:rotate-180 group-data-[closing=true]:rotate-0"
                    />
                  </summary>
                  <div className="sfm-details-menu absolute right-0 top-full z-50 mt-2 w-52 sm:w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10">
                    {overflowItems.map((item) => {
                      const Icon = item.tab.icon;
                      const active = activeSection === item.tab.id;
                      return (
                        <button
                          key={item.tab.id}
                          type="button"
                          onClick={() => handleNavigate(item.tab.id)}
                          aria-current={active ? "page" : undefined}
                          className={
                            "flex min-h-10 w-full items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm font-medium transition " +
                            (active
                              ? "bg-emerald-50 text-emerald-800"
                              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900")
                          }
                        >
                          <Icon
                            size={16}
                            className={
                              "shrink-0 " +
                              (active ? "text-emerald-600" : "text-slate-400")
                            }
                          />
                          <span>{item.tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </details>
              )}
              <div
                ref={navigationMeasureRef}
                aria-hidden="true"
                className="pointer-events-none invisible absolute left-0 top-0 -z-10 flex items-center gap-1 whitespace-nowrap"
              >
                {navigationTabs.map((tab) => (
                  <span
                    key={tab.id}
                    data-nav-measure
                    className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 border-b-2 px-2 py-3 text-xs font-medium sm:gap-2 sm:px-3.5 sm:py-3.5 sm:text-sm"
                  >
                    <tab.icon size={15} className="shrink-0 sm:size-4" />
                    <span>{tab.label}</span>
                  </span>
                ))}
                <span
                  data-nav-more-measure
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-2 py-3 text-xs font-medium sm:gap-2 sm:px-3 sm:py-3.5 sm:text-sm"
                >
                  <MoreHorizontal size={15} className="shrink-0 sm:size-4" />
                  <span>More</span>
                  <ChevronDown size={14} className="shrink-0" />
                </span>
              </div>
            </>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
