import { USER_GUIDE_AVAILABLE, USER_GUIDE_URL } from "@/lib/user-guide";

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-border bg-surface py-2.5 md:py-4">
      <div className="mx-auto flex w-full max-w-[90rem] flex-col items-center justify-between gap-1 px-4 text-center text-xs text-text-muted sm:flex-row sm:px-6 sm:text-left xl:px-8">
        <p>© {new Date().getFullYear()} PondoTa</p>
        <nav aria-label="Help and legal information" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          {USER_GUIDE_AVAILABLE && (
            <a href={USER_GUIDE_URL} download className="font-medium text-text-muted underline-offset-4 hover:text-primary hover:underline">User Guide (PDF)</a>
          )}
          <a
            href="/privacy-policy"
            className="font-medium text-text-muted underline-offset-4 hover:text-primary hover:underline"
          >
            Privacy Policy
          </a>
          <a
            href="/terms-of-service"
            className="font-medium text-text-muted underline-offset-4 hover:text-primary hover:underline"
          >
            Terms of Service
          </a>
        </nav>
      </div>
    </footer>
  );
}
