"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

const pad = (value: number) => String(value).padStart(2, "0");
const toIso = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseIso = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
};

export default function TailwindDatePicker({ value, onChange, className, required = false, disabled = false }: {
  value: string;
  onChange: (value: string) => void;
  className: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => value ? parseIso(value) : new Date());
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedDate = value ? parseIso(value) : null;
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const monthLabel = visibleMonth.toLocaleDateString("en-PH", { month: "long", year: "numeric" });
  const days = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const count = new Date(year, month + 1, 0).getDate();
    return [...Array(firstDay).fill(null), ...Array.from({ length: count }, (_, index) => index + 1)];
  }, [year, month]);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", handlePointer);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const moveMonth = (amount: number) => setVisibleMonth(current => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  const chooseDate = (day: number) => {
    onChange(toIso(new Date(year, month, day, 12)));
    setOpen(false);
  };

  return <div ref={rootRef} className="relative">
    <button type="button" disabled={disabled} aria-label="Open calendar" aria-haspopup="dialog" aria-expanded={open} onClick={() => {
      if (!open && value) setVisibleMonth(parseIso(value));
      setOpen(current => !current);
    }} className={className + " flex cursor-pointer items-center justify-between gap-3 text-left disabled:cursor-not-allowed disabled:opacity-50"}>
      <span className={value ? "text-slate-800" : "text-slate-400"}>{selectedDate ? selectedDate.toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" }) : "Select date"}</span>
      <CalendarDays size={16} className="shrink-0 text-slate-400"/>
    </button>
    {required && <input aria-hidden="true" tabIndex={-1} required value={value} onChange={() => undefined} className="pointer-events-none absolute h-px w-px opacity-0"/>}
    {open && <div role="dialog" aria-label="Choose a date" className="absolute left-0 top-[calc(100%+8px)] z-[80] w-[min(320px,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl shadow-slate-900/15 animate-content-enter">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => moveMonth(-1)} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"><ChevronLeft size={18}/></button>
        <p className="text-sm font-bold text-slate-800">{monthLabel}</p>
        <button type="button" aria-label="Next month" onClick={() => moveMonth(1)} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"><ChevronRight size={18}/></button>
      </div>
      <div className="mb-1 grid grid-cols-7 text-center">{["Su","Mo","Tu","We","Th","Fr","Sa"].map(day => <span key={day} className="py-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">{day}</span>)}</div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day, index) => {
          if (day === null) return <span key={"blank-" + index} className="h-9"/>;
          const dateValue = toIso(new Date(year, month, day, 12));
          const selected = value === dateValue;
          const today = toIso(new Date()) === dateValue;
          return <button key={dateValue} type="button" onClick={() => chooseDate(day)} aria-pressed={selected} className={"h-9 rounded-lg text-xs font-medium transition " + (selected ? "bg-emerald-600 text-white shadow-sm" : today ? "border border-emerald-300 bg-emerald-50 text-emerald-800" : "text-slate-700 hover:bg-slate-100")}>{day}</button>;
        })}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2">
        <button type="button" onClick={() => { onChange(""); setOpen(false); }} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100">Clear</button>
        <button type="button" onClick={() => { const now = new Date(); setVisibleMonth(new Date(now.getFullYear(), now.getMonth(), 1)); onChange(toIso(now)); setOpen(false); }} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50">Today</button>
      </div>
    </div>}
  </div>;
}
