"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type SplashScreenProps = {
  visible: boolean;
};

const MINIMUM_SPLASH_DURATION = 1400;
const FADE_OUT_DURATION = 280;

export default function SplashScreen({ visible }: SplashScreenProps) {
  const [mounted, setMounted] = useState(true);
  const [hiding, setHiding] = useState(false);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    if (startedAt.current === null) {
      startedAt.current = Date.now();
    }

    if (visible) {
      setMounted(true);
      setHiding(false);
      return;
    }

    const elapsed = Date.now() - startedAt.current;
    const remaining = Math.max(0, MINIMUM_SPLASH_DURATION - elapsed);
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const hideTimeout = window.setTimeout(() => {
      setHiding(true);
      if (reducedMotion) {
        setMounted(false);
      }
    }, remaining);

    const unmountTimeout = reducedMotion
      ? null
      : window.setTimeout(
          () => setMounted(false),
          remaining + FADE_OUT_DURATION,
        );

    return () => {
      window.clearTimeout(hideTimeout);
      if (unmountTimeout !== null) {
        window.clearTimeout(unmountTimeout);
      }
    };
  }, [visible]);

  if (!mounted) return null;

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
      <div className="flex w-full max-w-xs flex-col items-center text-center">
        <Image
          src="/PondoTaLogo.svg"
          alt="PondoTa"
          width={224}
          height={96}
          priority
          className="h-auto w-52 max-w-full object-contain sm:w-56"
        />
        <p className="mt-7 text-sm font-medium tracking-wide text-text-muted">
          Getting things ready...
        </p>
        <div
          className="mt-5 flex h-5 items-end justify-center gap-1.5"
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
