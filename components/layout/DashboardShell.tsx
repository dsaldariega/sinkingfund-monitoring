"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Banknote, LayoutDashboard, Menu, Moon, Sun, Users, CreditCard } from "lucide-react";
import type { DashboardShellProps } from "@/lib/types";

const navigation = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Members", href: "/members", icon: Users },
  { label: "Loans", href: "/loans", icon: Banknote },
  { label: "Payments", href: "/payments", icon: CreditCard },
  { label: "Audit", href: "/audit", icon: Activity },
];

export default function DashboardShell({ children }: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("dlmsf-theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const enabled = savedTheme ? savedTheme === "dark" : prefersDark;
    setDarkMode(enabled);
    document.documentElement.classList.toggle("dark", enabled);
  }, []);

  function toggleDarkMode() {
    setDarkMode((current) => {
      const next = !current;
      document.documentElement.classList.toggle("dark", next);
      window.localStorage.setItem("dlmsf-theme", next ? "dark" : "light");
      return next;
    });
  }

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  const currentPage = navigation.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.label ?? "Dashboard";
  const breadcrumbItems = [{ label: "Home", href: "/dashboard" }, ...(currentPage !== "Dashboard" ? [{ label: currentPage }] : [])];

  return (
    <div className="min-h-screen bg-[#f4f6f9] text-slate-800">
      {mobileOpen && <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" />}
      <aside id="dlmsf-sidebar" aria-label="Main sidebar" className={`dlmsf-sidebar fixed inset-y-0 left-0 z-50 flex w-65 flex-col transition-all duration-200 lg:w-65 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} ${desktopSidebarOpen ? "lg:translate-x-0" : "lg:-translate-x-full"}`}>
        <div className="dlmsf-brand flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4">
          <Link href="/dashboard" onClick={() => setMobileOpen(false)} title="Sinking Fund Monitoring" className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-sm font-bold text-white">SF</span>
            <span className="dlmsf-brand-text truncate text-lg font-bold tracking-tight">Sinking Fund</span>
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-5">
          <p className="dlmsf-muted mb-3 px-3 text-xs font-semibold uppercase tracking-wider">Workspace</p>
          <nav aria-label="Main navigation" className="space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} aria-current={active ? "page" : undefined} data-active={active ? "true" : "false"} className={`dlmsf-nav-link flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${active ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}><Icon size={19} className="shrink-0" /><span>{item.label}</span>{active && <span className="ml-auto size-1.5 rounded-full bg-emerald-600" />}</Link>;
            })}
          </nav>
        </div>
        <div className="border-t border-white/10 p-3"><div className="rounded-lg bg-white/5 px-3 py-3"><p className="dlmsf-brand-text text-xs font-semibold">Sinking Fund Monitoring</p><p className="dlmsf-muted mt-1 text-xs">Administrator workspace</p></div></div>
      </aside>
      <div className={`min-h-screen transition-[margin] duration-200 ${desktopSidebarOpen ? "lg:ml-65" : "lg:ml-0"}`}>
        <header className="dlmsf-navbar sticky top-0 z-30 flex h-16 w-full items-center justify-between gap-3 border-b border-slate-200 bg-white px-2 sm:px-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button type="button" onClick={() => { if (window.matchMedia("(min-width: 1024px)").matches) setDesktopSidebarOpen((open) => !open); else setMobileOpen(true); }} aria-label="Toggle navigation" aria-expanded={desktopSidebarOpen || mobileOpen} aria-controls="dlmsf-sidebar" className="dlmsf-btn dlmsf-btn-outline dlmsf-btn-sm min-h-0! border-0! p-2!"><Menu size={21} /></button>
            <div className="min-w-0"><h1 className="truncate text-lg font-semibold text-slate-900">{currentPage}</h1><p className="hidden text-xs text-slate-500 sm:block">Sinking Fund Monitoring</p></div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span className="hidden text-sm text-slate-600 sm:inline">Administrator</span>
            <button type="button" onClick={toggleDarkMode} aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"} aria-pressed={darkMode} title={darkMode ? "Switch to light mode" : "Switch to dark mode"} className="dlmsf-btn dlmsf-btn-outline dlmsf-btn-sm min-h-0! border-0! p-2.5!">{darkMode ? <Sun size={20} /> : <Moon size={20} />}</button>
          </div>
        </header>
        <main id="main-content" className="min-h-[calc(100vh-8rem)] p-4 sm:p-6 lg:p-8"><div className="mx-auto w-full max-w-400"><nav aria-label="Breadcrumb" className="dlmsf-breadcrumbs mb-4">{breadcrumbItems.map((item, index) => <span key={item.label} className="flex items-center gap-1.5">{index > 0 && <span aria-hidden="true" className="text-slate-300">/</span>}{item.href ? <Link href={item.href} className="hover:text-emerald-700">{item.label}</Link> : <span className="font-medium text-slate-500">{item.label}</span>}</span>)}</nav>{children}</div></main>
        <footer className="border-t border-slate-200 bg-white px-6 py-4 text-center text-xs text-slate-500">© {new Date().getFullYear()} Sinking Fund Monitoring</footer>
      </div>
    </div>
  );
}
