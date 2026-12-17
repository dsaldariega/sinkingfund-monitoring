"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

const pad = (value: number) => String(value).padStart(2, "0");
const toIso = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseIso = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
};

export default function TailwindDatePicker({
  value,
  onChange,
  className,
  required = false,
  disabled = false,
  min,
  max,
  sundayOnly = false,
}: {
  value: string;
  onChange: (value: string) => void;
  className: string;
  required?: boolean;
  disabled?: boolean;
  min?: string;
  max?: string;
  sundayOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() =>
    value ? parseIso(value) : new Date(),
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const [calendarPosition, setCalendarPosition] = useState<{
    top: number;
    left: number;
    width: number;
    originY: "top" | "bottom";
  } | null>(null);

  const selectedDate = value ? parseIso(value) : null;
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const monthLabel = visibleMonth.toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
  });

  const days = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const count = new Date(year, month + 1, 0).getDate();
    return [
      ...Array(firstDay).fill(null),
      ...Array.from({ length: count }, (_, index) => index + 1),
    ];
  }, [year, month]);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        rootRef.current?.contains(target) ||
        calendarRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointer);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }

    const updatePosition = () => {
      const trigger = rootRef.current?.getBoundingClientRect();
      if (!trigger) return;

      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const viewportPadding = 12;

      const width = Math.min(
        320,
        Math.max(240, trigger.width, viewportWidth - viewportPadding * 2),
      );
      const popoverHeight = calendarRef.current?.offsetHeight ?? 344;
      const below = viewportTop + viewportHeight - trigger.bottom;
      const openUpward =
        below < popoverHeight + 12 && trigger.top > popoverHeight + 12;

      const preferredTop = openUpward
        ? trigger.top - popoverHeight - 8
        : trigger.bottom + 8;

      const top = Math.max(
        viewportTop + viewportPadding,
        Math.min(
          preferredTop,
          viewportTop + viewportHeight - popoverHeight - viewportPadding,
        ),
      );
      const left = Math.max(
        viewportLeft + viewportPadding,
        Math.min(
          trigger.left,
          viewportLeft + viewportWidth - width - viewportPadding,
        ),
      );

      setCalendarPosition({
        top,
        left,
        width,
        originY: openUpward ? "bottom" : "top",
      });
    };

    updatePosition();

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId: number | null = null;
    if (prefersReducedMotion) {
      setEntered(true);
    } else {
      rafId = window.requestAnimationFrame(() => {
        setEntered(true);
      });
    }

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.visualViewport?.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("scroll", updatePosition);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.visualViewport?.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("scroll", updatePosition);
    };
  }, [open, visibleMonth]);

  const moveMonth = (amount: number) =>
    setVisibleMonth(
      (current) =>
        new Date(current.getFullYear(), current.getMonth() + amount, 1),
    );

  const chooseDate = (day: number) => {
    const chosen = toIso(new Date(year, month, day, 12));
    if (
      (min && chosen < min) ||
      (max && chosen > max) ||
      (sundayOnly && new Date(year, month, day, 12).getDay() !== 0)
    ) {
      return;
    }
    onChange(chosen);
    setOpen(false);
  };

  const originY = calendarPosition?.originY ?? "top";
  const closedOffsetClass =
    originY === "bottom"
      ? "opacity-0 scale-95 translate-y-1.5"
      : "opacity-0 scale-95 -translate-y-1.5";
  const openMotionClass = "opacity-100 scale-100 translate-y-0";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-label="Open calendar"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            if (value) setVisibleMonth(parseIso(value));
          }
          setOpen((current) => !current);
        }}
        className={
          className +
          " flex cursor-pointer items-center justify-between gap-3 text-left disabled:cursor-not-allowed disabled:opacity-50"
        }
      >
        <span className={value ? "text-slate-800" : "text-slate-400"}>
          {selectedDate
            ? selectedDate.toLocaleDateString("en-PH", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : "Select date"}
        </span>
        <CalendarDays size={16} className="shrink-0 text-slate-400" />
      </button>

      {required && (
        <input
          aria-hidden="true"
          tabIndex={-1}
          required
          value={value}
          onChange={() => undefined}
          className="pointer-events-none absolute h-px w-px opacity-0"
        />
      )}

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={calendarRef}
            role="dialog"
            aria-label="Choose a date"
            style={{
              position: "fixed",
              top: calendarPosition?.top ?? 0,
              left: calendarPosition?.left ?? 0,
              width: calendarPosition?.width ?? 300,
              transformOrigin: `left ${originY}`,
              visibility: calendarPosition ? "visible" : "hidden",
            }}
            className={
              "sfm-date-picker-popover z-[9999] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl shadow-slate-900/20 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none " +
              (entered ? openMotionClass : closedOffsetClass)
            }
          >
            <div className="mb-3 flex items-center justify-between">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => moveMonth(-1)}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <ChevronLeft size={18} />
              </button>
              <p className="text-sm font-bold text-slate-800">{monthLabel}</p>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => moveMonth(1)}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            <div className="mb-1 grid grid-cols-7 text-center">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
                <span
                  key={day}
                  className="py-2 text-[10px] font-bold uppercase tracking-wide text-slate-400"
                >
                  {day}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {days.map((day, index) => {
                if (day === null)
                  return <span key={"blank-" + index} className="h-9" />;
                const dateValue = toIso(new Date(year, month, day, 12));
                const selected = value === dateValue;
                const today = toIso(new Date()) === dateValue;
                const unavailable = Boolean(
                  (min && dateValue < min) ||
                  (max && dateValue > max) ||
                  (sundayOnly && new Date(year, month, day, 12).getDay() !== 0),
                );
                return (
                  <button
                    key={dateValue}
                    type="button"
                    disabled={unavailable}
                    onClick={() => chooseDate(day)}
                    aria-pressed={selected}
                    className={
                      "!h-9 !min-h-0 rounded-lg text-xs font-medium leading-none transition disabled:cursor-not-allowed disabled:text-slate-200 " +
                      (selected
                        ? "bg-emerald-600 text-white shadow-sm"
                        : today
                          ? "border border-emerald-300 bg-emerald-50 text-emerald-800"
                          : unavailable
                            ? ""
                            : "text-slate-700 hover:bg-slate-100")
                    }
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={Boolean(
                  (min &&
                    (sundayOnly
                      ? toIso(
                          new Date(
                            new Date().getFullYear(),
                            new Date().getMonth(),
                            new Date().getDate() - new Date().getDay(),
                            12,
                          ),
                        )
                      : toIso(new Date())) < min) ||
                  (max &&
                    (sundayOnly
                      ? toIso(
                          new Date(
                            new Date().getFullYear(),
                            new Date().getMonth(),
                            new Date().getDate() - new Date().getDay(),
                            12,
                          ),
                        )
                      : toIso(new Date())) > max),
                )}
                onClick={() => {
                  const now = new Date();
                  if (sundayOnly) now.setDate(now.getDate() - now.getDay());
                  const chosen = toIso(now);
                  setVisibleMonth(
                    new Date(now.getFullYear(), now.getMonth(), 1),
                  );
                  onChange(chosen);
                  setOpen(false);
                }}
                className="rounded-lg px-2 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-30"
              >
                {sundayOnly ? "This week" : "Today"}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
