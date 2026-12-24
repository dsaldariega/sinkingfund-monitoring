"use client";

import { BookOpen, ChevronDown, Download, Sparkles } from "lucide-react";
import { USER_GUIDE_AVAILABLE, USER_GUIDE_URL, USER_GUIDE_VERSION } from "@/lib/user-guide";
import { APP_RELEASES, APP_VERSION } from "@/lib/app-releases";

/** Product-wide release history, independent of the selected group. */
export default function AppChangelog() {
  return (
    <section
      aria-labelledby="app-changelog-heading"
      className="rounded-2xl border border-border bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <BookOpen size={20} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 id="app-changelog-heading" className="text-base font-bold text-text-primary">
              App Updates &amp; Changelog
            </h3>
            <p className="mt-1 max-w-xl text-xs leading-5 text-text-muted">
              See what has shipped in PondoTa. Upcoming features appear here only after release.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-primary/25 bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary">
          Version {APP_VERSION}
        </span>
      </div>

      {USER_GUIDE_AVAILABLE && (
        <div className="mt-5 flex flex-col gap-3 rounded-xl border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-text-primary">PondoTa User Guide</h4>
            <p className="mt-1 text-xs leading-5 text-text-muted">Version {USER_GUIDE_VERSION} · PDF · Setup, collections, loans, reports and backups.</p>
          </div>
          <a href={USER_GUIDE_URL} download className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary-hover sm:w-auto">
            <Download size={16} aria-hidden="true" /> Download User Guide
          </a>
        </div>
      )}

      <div className="mt-5 space-y-3">
        {APP_RELEASES.map((release, index) => (
          <details
            key={release.version}
            open={index === 0}
            className="group rounded-xl border border-border bg-background"
          >
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 marker:hidden [&::-webkit-details-marker]:hidden">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-bold text-sm text-text-primary">v{release.version}</span>
                {index === 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">
                    <Sparkles size={11} aria-hidden="true" /> Latest
                  </span>
                )}
                <span className="text-xs text-text-muted">{release.title} · {release.date}</span>
              </div>
              <ChevronDown size={17} aria-hidden="true" className="shrink-0 text-text-muted transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-4 border-t border-border px-4 py-4">
              <p className="text-sm leading-6 text-text-muted">{release.summary}</p>
              {release.groups.map((group) => (
                <div key={group.title} className="space-y-2">
                  <h4 className="text-xs font-bold text-text-primary">{group.title}</h4>
                  <ul className="list-disc space-y-1.5 pl-5 text-xs leading-5 text-text-muted">
                    {group.changes.map((change) => <li key={change}>{change}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
