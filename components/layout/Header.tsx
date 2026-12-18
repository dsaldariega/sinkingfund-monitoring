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
  Moon,
  Settings2,
  Sun,
  type LucideIcon,
} from "lucide-react";
import TailwindDropdown from "@/components/ui/TailwindDropdown";
import { useTheme } from "@/components/theme/ThemeProvider";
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
  const { theme, toggleTheme } = useTheme();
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
            ? "border-primary bg-primary-soft text-primary"
            : "border-transparent text-text-muted hover:border-border hover:text-text-primary")
        }
      >
        <Icon
          size={15}
          className={
            "shrink-0 sm:size-4 " +
            (active
              ? "bg-primary-soft text-primary"
              : "text-text-muted group-hover:text-text-muted")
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

  const activeWorkspaces = workspaces.filter((item) => !item.isArchived);

  return (
    <header className="sticky top-0 z-40 overflow-x-clip border-b border-border/80 bg-surface/95 shadow-[0_1px_5px_rgba(15,23,42,.035)] backdrop-blur-xl">
      <div className="mx-auto w-full max-w-360 px-3 sm:px-4 lg:px-6 xl:px-8">
        <div className="flex min-w-0 flex-row flex-nowrap items-center justify-between gap-2 py-2 sm:py-3 lg:gap-4 xl:gap-6">
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <div className="relative size-9 shrink-0 overflow-hidden rounded-xl border border-border/70 bg-surface shadow-sm sm:size-10">
              <Image
                src="/pondota-logo.webp"
                alt="PondoTa"
                width={40}
                height={40}
                priority
                className="block size-full object-cover"
              />
            </div>
            {!workspace ? (
              <div className="min-w-0">
                <h1 className="min-w-0 whitespace-nowrap text-base font-bold leading-5 tracking-tight text-text-primary sm:text-lg">
                  PondoTa
                </h1>
              </div>
            ) : (
              <div className="hidden min-w-0 xl:block">
                <div className="flex items-center gap-2">
                  <h1 className="min-w-0 whitespace-nowrap text-lg font-bold leading-5 tracking-tight text-text-primary">
                    PondoTa
                  </h1>
                  {isSampleWorkspace && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-warning/30 bg-warning-soft px-2 py-0.5 text-[10px] font-bold text-warning">
                      <FlaskConical size={11} aria-hidden="true" /> SAMPLE
                    </span>
                  )}
                </div>
                <p className="whitespace-nowrap text-xs text-text-muted">
                  Group Fund Management
                </p>
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-nowrap items-center justify-end gap-1.5 sm:gap-2">
            {activeWorkspaces.length > 0 && (
              <div className="min-w-0 flex-1">
                <TailwindDropdown
                  ariaLabel="Sinking Fund Group"
                  value={workspaceId}
                  onChange={onSelectWorkspace}
                  onCreate={onOpenNewGroup}
                  createLabel="New Group"
                  options={activeWorkspaces.map((item) => ({
                    value: item.id,
                    label: item.isSample ? "SAMPLE · " + item.name : item.name,
                  }))}
                  className="w-full"
                />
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
                        <div className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-background px-2 text-[11px] font-semibold text-text-muted md:px-2.5 md:text-xs lg:px-3">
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
                      <div className="inline-flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-primary/25 bg-primary-soft px-2 text-[11px] font-semibold text-primary md:gap-1.5 md:px-2.5 md:text-xs lg:px-3">
                        <span className="size-1.5 animate-pulse rounded-full bg-primary md:size-2" />
                        <span className="md:hidden">{shortLabel}</span>
                        <span className="hidden md:inline">
                          {fullLabel} · Active
                        </span>
                      </div>
                    );
                  })()}
                </div>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-text-primary transition hover:bg-surface-hover"
              >
                {theme === "dark" ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
              </button>
              {workspace && (
                <>
                  <button
                    type="button"
                    onClick={() => handleNavigate("demo-space")}
                    aria-label="Demo Space"
                    className="inline-flex size-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-warning/30 bg-warning-soft text-xs font-semibold text-warning transition-colors hover:bg-warning-soft md:w-auto md:px-2.5 lg:gap-2 lg:px-3 lg:text-sm"
                  >
                    <FlaskConical
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-warning"
                    />
                    <span className="hidden md:inline">Demo Space</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate("settings")}
                    aria-label="Settings"
                    className="inline-flex size-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface text-sm font-semibold text-text-primary transition hover:border-border hover:bg-background md:w-auto md:px-2.5 md:text-xs lg:px-4 lg:text-sm"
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
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-transparent text-text-muted hover:border-border hover:text-text-primary")
                    }
                  >
                    <MoreHorizontal size={16} className="text-text-muted" />
                    More
                    <ChevronDown
                      size={14}
                      className="text-text-muted transition-transform group-open:rotate-180 group-data-[closing=true]:rotate-0"
                    />
                  </summary>
                  <div className="sfm-details-menu absolute right-0 top-full z-50 mt-2 w-52 sm:w-60 rounded-xl border border-border bg-white p-1.5 shadow-xl shadow-slate-900/10">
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
                              ? "bg-primary-soft text-primary"
                              : "text-text-muted hover:bg-background hover:text-text-primary")
                          }
                        >
                          <Icon
                            size={16}
                            className={
                              "shrink-0 " +
                              (active ? "text-primary" : "text-text-muted")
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
