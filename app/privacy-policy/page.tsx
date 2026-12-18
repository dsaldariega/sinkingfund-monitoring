import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

const section = "mt-8";
const heading = "text-base font-bold text-slate-900";
const paragraph = "mt-2 text-sm leading-7 text-slate-600";

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 sm:py-12">
      <article className="mx-auto max-w-3xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 bg-emerald-50/70 px-6 py-8 sm:px-10">
          <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-800 hover:text-emerald-950">
            <ArrowLeft size={16} /> Back to system
          </Link>
          <div className="mt-7 flex size-11 items-center justify-center rounded-2xl bg-white text-emerald-800 shadow-sm">
            <ShieldCheck size={22} />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Privacy Policy</h1>
          <p className="mt-2 text-sm text-slate-600">Sinking Fund Monitoring · Effective December 14, 2026</p>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-700">This page explains, in simple terms, what information the system uses and how you can look after it.</p>
        </header>
        <div className="px-6 py-8 sm:px-10 sm:py-10">
          <section>
            <h2 className={heading}>1. Information saved in the system</h2>
            <p className={paragraph}>The system may contain group details, member names and contact details entered by an administrator, contribution records, loan details, repayments, fund distribution details, and activity history. Please enter only information needed to manage your group.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>2. Where your information is kept</h2>
            <p className={paragraph}>Group records are saved in the browser on the device being used. The system does not require members or administrators to create an account. Information saved in one browser is not automatically shared with another device.</p>
            <p className={paragraph}>If browser data is cleared, or the device is lost or damaged, information saved only on that device may be lost. Administrators should make regular backups and keep them somewhere safe.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>3. Optional Google Drive backups</h2>
            <p className={paragraph}>An administrator may choose to connect Google Drive to save, find, or restore group backups. When connected, the system uses the Google account permission you approve to work with backup files created by this system. Backup files are stored in your Google Drive and are subject to Google&apos;s own terms and privacy practices.</p>
            <p className={paragraph}>The connected Google account email may be shown in the system so the administrator can identify the account in use. The temporary access permission is used in the browser to perform the requested Drive action. You can disconnect Google Drive from the system at any time; this does not delete backup files already saved in your Drive. You can manage or delete those files directly in Google Drive.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>4. Who can see the information</h2>
            <p className={paragraph}>Anyone who can use the same browser profile or access an exported backup may be able to view the group information. Administrators are responsible for limiting device access, protecting backup files, and getting any permission needed before entering another person&apos;s information.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>5. How to remove information</h2>
            <p className={paragraph}>Administrators can manage or remove group records using the options available in the system. Removing information from the current browser does not automatically remove backup copies saved on a device or in Google Drive. Those copies must be deleted separately.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>6. Optional website analytics and performance monitoring</h2>
            <p className={paragraph}>When enabled for the deployed application, Sinking Fund Monitoring uses Vercel&apos;s official Next.js integrations (`@vercel/analytics` and `@vercel/speed-insights`) to report aggregate website visits and page views and measure real-world page performance. These packages do not collect analytics data in local development mode. These services may process page/route information, referrer information, and general browser, device, or geographic information to provide their reports and performance measurements.</p>
            <p className={paragraph}>The application does not configure custom product-usage events, session recordings, or automatic form/click capture. It does not deliberately send group names, member names, account details, record identifiers, contribution or loan amounts, balances, form contents, or other financial records to these services. Vercel processes collected data under its own privacy and data-processing terms. The application administrator can disable these services in the Vercel project settings or remove their integration from the application.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>7. Changes to this policy</h2>
            <p className={paragraph}>This policy may be updated when the system or its features change. The latest version will be available on this page.</p>
          </section>
          <section className={section}>
            <h2 className={heading}>8. Questions or privacy concerns</h2>
            <p className={paragraph}>For questions about this Privacy Policy or the handling of information in the system, contact <a className="font-semibold text-emerald-800 underline underline-offset-2" href="mailto:dsaldariega@gmail.com">dsaldariega@gmail.com</a>.</p>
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
