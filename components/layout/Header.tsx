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
  selectedYear: FiscalYearRecord | undefined;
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
  selectedYear,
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
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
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
            : "border-transparent text-text-muted hover:border-primary/25 hover:bg-primary-soft hover:text-primary")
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

  useLayoutEffect(() => {
    const details = desktopMoreRef.current;
    const menu = moreMenuRef.current;
    if (!moreOpen || !details?.open || !menu?.showPopover) return;

    // A top-layer menu is positioned against the viewport, outside the sticky header.
    const positionMenu = () => {
      const rect = details.getBoundingClientRect();
      const viewport = window.visualViewport;
      const right = (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth);
      const bottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight);
      const top = rect.bottom + 8;
      menu.style.top = `${top}px`;
      menu.style.right = `${window.innerWidth - Math.min(rect.right, right - 8)}px`;
      menu.style.maxHeight = `${Math.max(0, bottom - top - 8)}px`;
    };

    positionMenu();
    menu.showPopover();
    window.addEventListener("resize", positionMenu);
    window.visualViewport?.addEventListener("resize", positionMenu);
    window.visualViewport?.addEventListener("scroll", positionMenu);
    return () => {
      window.removeEventListener("resize", positionMenu);
      window.visualViewport?.removeEventListener("resize", positionMenu);
      window.visualViewport?.removeEventListener("scroll", positionMenu);
      if (menu.matches(":popover-open")) menu.hidePopover();
    };
  }, [moreOpen, overflowItems.length]);

  const activeWorkspaces = workspaces.filter((item) => !item.isArchived);

  return (
    <header className="sticky top-0 z-40 overflow-x-clip border-b border-border/80 bg-surface shadow-[0_1px_5px_rgba(0,0,0,.06)] lg:bg-surface/95 lg:backdrop-blur-xl">
      <div className="mx-auto w-full max-w-360 px-2 sm:px-4 lg:px-6 xl:px-8">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 py-2 md:flex md:flex-nowrap md:justify-between md:gap-2 md:py-3 lg:gap-4 xl:gap-6">
          <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-1.5 md:shrink-0 md:gap-2.5">
            <Image
              src="/PondoTaLogo.svg"
              alt="PondoTa"
              width={180}
              height={52}
              priority
              className="h-9 w-auto max-w-full md:h-11 lg:h-12"
            />
            {workspace && isSampleWorkspace && (
              <span className="hidden items-center gap-1 rounded-md border border-warning/30 bg-warning-soft px-2 py-0.5 text-[10px] font-bold text-warning-text md:inline-flex">
                <FlaskConical size={11} aria-hidden="true" /> SAMPLE
              </span>
            )}
          </div>

          <div className="contents md:flex md:min-w-0 md:flex-1 md:flex-nowrap md:items-center md:justify-end md:gap-2">
            {activeWorkspaces.length > 0 && (
              <div className="col-span-2 row-start-3 min-w-0 md:order-none md:basis-auto md:flex-1">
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

            <div className="col-start-2 row-start-1 flex shrink-0 items-center gap-1.5 md:gap-2">
              {workspace && (
                <div
                  className={
                    "hidden h-10 shrink-0 flex-col items-center justify-center whitespace-nowrap rounded-xl border px-2 text-[11px] font-semibold leading-tight md:inline-flex md:flex-row md:gap-1 md:text-xs " +
                    (selectedYear?.status === "active"
                      ? "border-primary/25 bg-primary-soft text-primary"
                      : "border-border bg-background text-text-muted")
                  }
                >
                  {selectedYear ? (
                    <>
                      <span className="sr-only">Viewing </span>
                      <span>{fiscalYearLabel(selectedYear)}</span>
                      <span className="hidden md:inline" aria-hidden="true">·</span>
                      <span className="capitalize">{selectedYear.status}</span>
                    </>
                  ) : (
                    <>
                      <span className="md:hidden">No FY</span>
                      <span className="hidden md:inline">No fiscal year selected</span>
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  theme === "dark"
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                title={
                  theme === "dark"
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-text-primary transition hover:border-primary/25 hover:bg-primary-soft hover:text-primary"
              >
                {theme === "dark" ? (
                  <Sun size={18} aria-hidden="true" />
                ) : (
                  <Moon size={18} aria-hidden="true" />
                )}
              </button>
              {workspace && (
                <>
                  <button
                    type="button"
                    onClick={() => handleNavigate("demo-space")}
                    aria-label="Demo Space"
                    className="inline-flex size-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-warning/30 bg-warning-soft text-xs font-semibold text-warning-text transition-colors hover:bg-warning/20 md:w-auto md:px-2.5 lg:gap-2 lg:px-3 lg:text-sm"
                  >
                    <FlaskConical
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-warning-text"
                    />
                    <span className="hidden md:inline">Demo Space</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate("settings")}
                    aria-label="Settings"
                    className="inline-flex size-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface text-sm font-semibold text-text-primary transition hover:border-primary/25 hover:bg-primary-soft hover:text-primary md:w-auto md:px-2.5 md:text-xs lg:px-4 lg:text-sm"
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

          {workspace && (
            <div className="col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-2 md:hidden">
              <span
                className={
                  "inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold " +
                  (selectedYear?.status === "active"
                    ? "border-primary/25 bg-primary-soft text-primary"
                    : "border-border bg-background text-text-muted")
                }
              >
                {selectedYear ? (
                  <>
                    <span>{fiscalYearLabel(selectedYear)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{selectedYear.status}</span>
                  </>
                ) : (
                  "No fiscal year selected"
                )}
              </span>
              {isSampleWorkspace && (
                <span className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-warning/30 bg-warning-soft px-2.5 py-1 text-xs font-bold text-warning-text">
                  <FlaskConical size={12} aria-hidden="true" />
                  SAMPLE
                </span>
              )}
            </div>
          )}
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
                    setMoreOpen(event.currentTarget.open);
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
                        : "border-transparent text-text-muted hover:border-primary/25 hover:bg-primary-soft hover:text-primary")
                    }
                  >
                    <MoreHorizontal size={16} className="text-text-muted" />
                    More
                    <ChevronDown
                      size={14}
                      className="text-text-muted transition-transform group-open:rotate-180 group-data-[closing=true]:rotate-0"
                    />
                  </summary>
                  <div
                    ref={moreMenuRef}
                    popover="manual"
                    className="sfm-details-menu absolute right-0 top-full z-50 mt-2 w-52 overflow-y-auto overscroll-contain text-text-primary [&:popover-open]:fixed [&:popover-open]:bottom-auto [&:popover-open]:left-auto [&:popover-open]:m-0 rounded-xl border border-border bg-surface p-1.5 shadow-xl shadow-black/20 sm:w-60"
                  >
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
                              : "text-text-muted hover:bg-surface-hover hover:text-text-primary")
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
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-2 py-3 text-xs font-medium sm:gap-2 sm:px-3.5 sm:py-3.5 sm:text-sm"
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
