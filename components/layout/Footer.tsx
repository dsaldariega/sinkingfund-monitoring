export default function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white py-2.5 md:py-4">
      <div className="mx-auto flex w-full max-w-[90rem] flex-col items-center justify-between gap-1 px-4 text-center text-xs text-slate-500 sm:flex-row sm:px-6 sm:text-left xl:px-8">
        <p>© {new Date().getFullYear()} Sinking Fund Monitoring</p>
        <nav aria-label="Legal information" className="flex items-center gap-4">
          <a
            href="/privacy-policy"
            className="font-medium text-slate-600 underline-offset-4 hover:text-emerald-700 hover:underline"
          >
            Privacy Policy
          </a>
          <a
            href="/terms-of-service"
            className="font-medium text-slate-600 underline-offset-4 hover:text-emerald-700 hover:underline"
          >
            Terms of Service
          </a>
        </nav>
      </div>
    </footer>
  );
}
