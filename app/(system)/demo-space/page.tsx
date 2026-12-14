"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FlaskConical, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import type { WorkspaceRecord } from "@/lib/db/indexed-db";
import { clearSampleWorkspaces, createSampleWorkspace, listSampleWorkspaces } from "@/lib/db/sample-workspace";

const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50";

export default function DemoSpacePage() {
  const router = useRouter();
  const [samples, setSamples] = useState<WorkspaceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = async () => {
    setSamples(await listSampleWorkspaces());
    setLoading(false);
  };

  useEffect(() => {
    void listSampleWorkspaces()
      .then(setSamples)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to load demo data."))
      .finally(() => setLoading(false));
  }, []);

  const enterDemo = (workspace: WorkspaceRecord) => {
    localStorage.setItem("sfm-workspace-id", workspace.id);
    window.dispatchEvent(new CustomEvent("sfm-workspace-change", { detail: { workspaceId: workspace.id } }));
    router.push("/dashboard");
  };

  const createDemo = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const workspace = await createSampleWorkspace();
      await refresh();
      setNotice("Sample group created. Your real groups were not changed.");
      enterDemo(workspace);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create the sample group.");
    } finally { setBusy(false); }
  };

  const clearDemo = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const count = await clearSampleWorkspaces();
      setSamples([]);
      setConfirmClear(false);
      const selected = localStorage.getItem("sfm-workspace-id");
      if (selected && samples.some((item) => item.id === selected)) {
        localStorage.removeItem("sfm-workspace-id");
        window.dispatchEvent(new CustomEvent("sfm-workspace-change", { detail: { workspaceId: "" } }));
      }
      setNotice(count + " sample group(s) cleared. All real groups and their records remain untouched.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to clear sample data.");
    } finally { setBusy(false); }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900 sm:px-6">
      <div className="mx-auto w-full max-w-5xl space-y-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a href="/dashboard" className="text-sm font-semibold text-slate-600 hover:text-emerald-700">← Back to treasury</a>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800"><FlaskConical size={14}/> DEMO SPACE</span>
        </div>
        <section className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-slate-50 p-6 shadow-sm sm:p-9">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800"><FlaskConical size={24}/></div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[.18em] text-emerald-800">Safe product walkthrough</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Explore with sample data</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">Try weekly collections, partial payments, member tiers, loans, and repayments in a separate demo group. Sample data is stored locally and is never mixed into your real groups.</p>
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-white/80 p-4 text-sm text-emerald-950"><ShieldCheck size={19} className="mt-0.5 shrink-0"/><p><strong>Isolation guarantee:</strong> the demo has its own workspace ID. Clearing it removes only groups marked as sample data; real groups and their records are left untouched.</p></div>
        </section>

        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-lg font-bold">Sample groups</h2><p className="mt-1 text-sm text-slate-500">Create a fresh demo group or return to an existing one.</p></div>
            <button type="button" className={primary} disabled={busy} onClick={() => void createDemo()}><FlaskConical size={16}/> Create Sample Group</button>
          </div>
          {loading ? <p className="py-8 text-center text-sm text-slate-500">Loading demo groups…</p> : samples.length ? (
            <div className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-100">
              {samples.map((sample) => <div key={sample.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-semibold">{sample.name}</p><p className="mt-1 text-xs text-slate-500">PHP · Sample data · Created {new Date(sample.createdAt).toLocaleDateString("en-PH")}</p></div><button type="button" className={secondary} onClick={() => enterDemo(sample)}>Open demo <ArrowRight size={15}/></button></div>)}
            </div>
          ) : <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-5 py-9 text-center"><p className="font-semibold text-slate-800">No sample group yet</p><p className="mt-1 text-sm text-slate-500">Create one to explore the dashboard with realistic Philippine sinking fund records.</p></div>}
        </section>

        {samples.length > 0 && <section className="rounded-2xl border border-rose-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Clear Sample Data</h2><p className="mt-1 text-sm text-slate-500">This will delete {samples.length} sample group(s) and their associated demo records.</p></div><button type="button" className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50" onClick={() => setConfirmClear(true)}><Trash2 size={15}/> Clear Sample Data</button></div>
        </section>}

        {confirmClear && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"><section role="dialog" aria-modal="true" aria-labelledby="clear-demo-title" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"><h2 id="clear-demo-title" className="text-lg font-bold">Clear {samples.length} sample group(s)?</h2><p className="mt-2 text-sm leading-6 text-slate-600">This permanently deletes only workspaces explicitly marked as sample data and all records belonging to those workspace IDs. <strong>Your real groups, contributions, loans, and audit history will not be touched.</strong></p><div className="mt-6 flex justify-end gap-2"><button type="button" className={secondary} disabled={busy} onClick={() => setConfirmClear(false)}>Cancel</button><button type="button" className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50" disabled={busy} onClick={() => void clearDemo()}>{busy ? <RefreshCw size={15} className="animate-spin"/> : <Trash2 size={15}/>} Clear sample data</button></div></section></div>}
      </div>
    </main>
  );
}
