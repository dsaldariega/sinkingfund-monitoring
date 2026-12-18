"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

type SplashScreenProps = {
  visible: boolean;
};

const SESSION_KEY = "pondota.initial-splash-shown";
const MINIMUM_SPLASH_DURATION = 3000;
const FADE_OUT_DURATION = 280;

export default function SplashScreen({ visible }: SplashScreenProps) {
  const [mounted, setMounted] = useState(true);
  const [hiding, setHiding] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);
  const startedAt = useRef<number | null>(null);
  const shouldShow = useRef(true);

  useLayoutEffect(() => {
    try {
      if (window.sessionStorage.getItem(SESSION_KEY) === "true") {
        shouldShow.current = false;
        setMounted(false);
      } else {
        // Do not mark the splash as shown yet. The initial data load may fail
        // or remain pending; in that case a refresh should show it again.
        startedAt.current = Date.now();
      }
    } catch {
      // If session storage is unavailable, fall back to showing the splash.
      startedAt.current = Date.now();
    }
    setSessionChecked(true);
  }, []);

  useEffect(() => {
    if (!sessionChecked || !shouldShow.current) return;

    if (visible) {
      setMounted(true);
      setHiding(false);
      return;
    }

    const elapsed = startedAt.current
      ? Date.now() - startedAt.current
      : MINIMUM_SPLASH_DURATION;
    const remaining = Math.max(0, MINIMUM_SPLASH_DURATION - elapsed);
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const hideTimeout = window.setTimeout(() => {
      // Only mark this tab session after the initial load has completed and
      // the splash has actually been shown for its minimum duration.
      try {
        window.sessionStorage.setItem(SESSION_KEY, "true");
      } catch {
        // The splash can still complete when storage is unavailable.
      }
      setHiding(true);
      if (reducedMotion) setMounted(false);
    }, remaining);

    const unmountTimeout = reducedMotion
      ? null
      : window.setTimeout(
          () => setMounted(false),
          remaining + FADE_OUT_DURATION,
        );

    return () => {
      window.clearTimeout(hideTimeout);
      if (unmountTimeout !== null) window.clearTimeout(unmountTimeout);
    };
  }, [visible, sessionChecked]);

  if (!mounted || !sessionChecked) return null;

  return (
    <div
      className={
        "pondota-splash fixed inset-0 z-[120] flex min-h-dvh items-center justify-center bg-background px-6 " +
        (hiding ? "pondota-splash-hidden" : "pondota-splash-visible")
      }
      role="status"
      aria-live="polite"
      aria-label="Getting things ready"
      aria-hidden={hiding}
    >
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <Image
          src="/PondoTaLogo.svg"
          alt="PondoTa"
          width={320}
          height={138}
          priority
          className="h-auto w-60 max-w-full object-contain sm:w-72 lg:w-80"
        />
        <p className="mt-9 text-base font-medium tracking-wide text-text-muted sm:mt-10 sm:text-lg">
          Getting things ready...
        </p>
        <div
          className="mt-6 flex h-6 items-end justify-center gap-2"
          aria-hidden="true"
        >
          <span className="pondota-splash-bar pondota-splash-bar-one" />
          <span className="pondota-splash-bar pondota-splash-bar-two" />
          <span className="pondota-splash-bar pondota-splash-bar-three" />
        </div>
      </div>
    </div>
  );
}
