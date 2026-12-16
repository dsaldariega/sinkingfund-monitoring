"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Plus } from "lucide-react";

export type DropdownOption = { value: string; label: string };

type MenuPosition = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
};

export default function TailwindDropdown({
  ariaLabel,
  value,
  onChange,
  options,
  className = "",
  compact = false,
  placeholder = "Select an option",
  onCreate,
  createLabel = "Create fiscal year",
  disabled = false,
}: {
  ariaLabel: string;
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  className?: string;
  compact?: boolean;
  placeholder?: string;
  onCreate?: () => void;
  createLabel?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        rootRef.current?.contains(target) ||
        listboxRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      if (!trigger) return;

      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const viewportPadding = 12;
      const gap = 8;
      const availableBelow = viewportTop + viewportHeight - trigger.bottom - gap - viewportPadding;
      const availableAbove = trigger.top - viewportTop - gap - viewportPadding;
      const shouldOpenAbove =
        availableBelow < Math.min(288, 220) &&
        availableAbove > availableBelow;
      const available = shouldOpenAbove ? availableAbove : availableBelow;
      const maxHeight = Math.max(80, Math.min(288, available, viewportHeight - viewportPadding * 2));
      const width = Math.min(Math.max(trigger.width, 160), Math.max(120, viewportWidth - viewportPadding * 2));
      const minLeft = viewportLeft + viewportPadding;
      const maxLeft = viewportLeft + viewportWidth - width - viewportPadding;
      const left = Math.max(minLeft, Math.min(trigger.left, maxLeft));
      const top = shouldOpenAbove
        ? Math.max(viewportTop + viewportPadding, trigger.top - gap - maxHeight)
        : Math.min(
            trigger.bottom + gap,
            viewportTop + viewportHeight - maxHeight - viewportPadding,
          );

      setMenuPosition({ top, left, width, maxHeight });
    };

    const frame = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.visualViewport?.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("scroll", updatePosition);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.visualViewport?.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("scroll", updatePosition);
    };
  }, [open, options.length, onCreate]);

  useEffect(() => {
    if (!open) return;
    const selectedOption = listboxRef.current?.querySelector<HTMLButtonElement>(
      '[role="option"][aria-selected="true"]',
    );
    const firstOption = listboxRef.current?.querySelector<HTMLButtonElement>(
      '[role="option"]',
    );
    (selectedOption ?? firstOption)?.focus();
  }, [open]);

  const handleListboxKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>,
  ) => {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        '[role="option"]',
      ),
    );
    if (!items.length) return;

    const currentIndex = items.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    let nextIndex = currentIndex;

    if (event.key === "ArrowDown") {
      nextIndex =
        currentIndex < 0 ? 0 : Math.min(items.length - 1, currentIndex + 1);
    } else if (event.key === "ArrowUp") {
      nextIndex =
        currentIndex < 0 ? items.length - 1 : Math.max(0, currentIndex - 1);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    items[nextIndex]?.focus();
  };

  const closeMenu = () => {
    setOpen(false);
    setMenuPosition(null);
  };

  return (
    <div ref={rootRef} className={"relative min-w-0 " + className}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        disabled={disabled}
        onClick={() => {
          if (open) {
            closeMenu();
          } else {
            setMenuPosition(null);
            setOpen(true);
          }
        }}
        className={
          "flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white text-left font-medium text-slate-800 shadow-sm outline-none transition hover:border-slate-300 hover:bg-slate-50 focus-visible:border-emerald-500 focus-visible:ring-4 focus-visible:ring-emerald-500/10 disabled:cursor-not-allowed disabled:opacity-50 " +
          (compact
            ? "min-w-0 w-full px-3 py-2 text-xs"
            : "px-3.5 py-2.5 text-sm")
        }
      >
        <span className={"truncate " + (selected ? "" : "text-slate-400")}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown
          size={compact ? 14 : 16}
          className={
            "shrink-0 text-slate-400 transition-transform " +
            (open ? "rotate-180" : "")
          }
        />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            onKeyDown={handleListboxKeyDown}
            style={{
              position: "fixed",
              top: menuPosition?.top ?? 0,
              left: menuPosition?.left ?? 0,
              width: menuPosition?.width ?? 0,
              maxHeight: menuPosition?.maxHeight ?? 0,
              visibility: menuPosition ? "visible" : "hidden",
              zIndex: 10000,
            }}
            className="animate-content-enter overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_14px_38px_rgba(15,23,42,.2)] ring-1 ring-slate-900/5"
          >
            {options.map((option) => (
              <button
                key={option.value || "__empty"}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={option.value === value}
                onClick={() => {
                  onChange(option.value);
                  closeMenu();
                  triggerRef.current?.focus();
                }}
                className={
                  "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition " +
                  (option.value === value
                    ? "bg-emerald-50 font-semibold text-emerald-800"
                    : "font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950")
                }
              >
                <span className="truncate">{option.label}</span>
                {option.value === value && (
                  <Check size={15} className="shrink-0 text-emerald-600" />
                )}
              </button>
            ))}
            {!options.length && (
              <p className="px-3 py-3 text-xs text-slate-500">
                No options available.
              </p>
            )}
            {onCreate && (
              <div className="mt-1 border-t border-slate-100 p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    closeMenu();
                    onCreate();
                  }}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <Plus size={14} />
                  {createLabel}
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
