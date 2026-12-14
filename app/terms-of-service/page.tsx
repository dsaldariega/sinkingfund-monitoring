import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

const section = "mt-8";
const heading = "text-base font-bold text-slate-900";
const paragraph = "mt-2 text-sm leading-7 text-slate-600";

export default function TermsOfServicePage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 sm:py-12">
      <article className="mx-auto max-w-3xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 bg-emerald-50/70 px-6 py-8 sm:px-10">
          <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-800 hover:text-emerald-950">
            <ArrowLeft size={16} /> Back to system
          </Link>
          <div className="mt-7 flex size-11 items-center justify-center rounded-2xl bg-white text-emerald-800 shadow-sm">
            <FileText size={22} />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Terms of Service</h1>
          <p className="mt-2 text-sm text-slate-600">Sinking Fund Monitoring · Effective December 14, 2026</p>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-700">These simple terms explain the responsibilities of anyone who uses Sinking Fund Monitoring.</p>
        </header>
        <div className="px-6 py-8 sm:px-10 sm:py-10">
          <section>
            <h2 className={heading}>1. What the system is for</h2>
            <p className={paragraph}>Sinking Fund Monitoring is a record-keeping tool for groups. It helps administrators organize member details, contributions, loans, repayments, group activity, and planned fund distributions.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>2. Administrator responsibilities</h2>
            <p className={paragraph}>The administrator is responsible for entering complete and accurate information, checking calculations and records, correcting mistakes, and making sure group members understand the group&apos;s own rules and arrangements.</p>
            <p className={paragraph}>The administrator must have the appropriate permission to enter and manage members&apos; personal information and must keep devices and backup files secure.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>3. Financial decisions and records</h2>
            <p className={paragraph}>The system is provided to help organize records. It does not hold, transfer, collect, or disburse money, and it does not verify that a contribution, loan, repayment, or distribution has actually taken place.</p>
            <p className={paragraph}>The system is not financial, accounting, tax, or legal advice. Groups and administrators remain responsible for reviewing their records and making their own decisions.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>4. Your data and backups</h2>
            <p className={paragraph}>Records are saved in the browser being used. Administrators are responsible for keeping regular backups and checking that important information can be restored. Optional Google Drive backup files are saved in the administrator&apos;s own Google Drive account.</p>
            <p className={paragraph}>The administrator is responsible for protecting access to the device and any downloaded or Drive backup files. Deleting records from the system does not automatically delete separate backup copies.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>5. Acceptable use</h2>
            <p className={paragraph}>Do not use the system for unlawful activities, to enter information without permission, or to interfere with the system or another person&apos;s use of it. Do not rely on the system as the only copy of important financial records.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>6. Availability and changes</h2>
            <p className={paragraph}>The system is provided as available. Features may be changed, improved, temporarily unavailable, or discontinued. Keep your own copies of important records and backups.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>7. Questions</h2>
            <p className={paragraph}>For questions about these terms, contact <a className="font-semibold text-emerald-800 underline underline-offset-2" href="mailto:dsaldariega@gmail.com">dsaldariega@gmail.com</a>.</p>
          </section>
          <div className="mt-10 border-t border-slate-100 pt-6">
            <Link href="/dashboard" className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-900">
              <ArrowLeft size={16} /> Back to Sinking Fund Monitoring
            </Link>
          </div>
        </div>
      </article>
      <p className="mx-auto mt-5 max-w-3xl text-center text-xs text-slate-400">Sinking Fund Monitoring</p>
    </main>
  );
}
