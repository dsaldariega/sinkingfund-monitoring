"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type SplashScreenProps = {
  visible: boolean;
};

export default function SplashScreen({ visible }: SplashScreenProps) {
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const timeout = window.setTimeout(
      () => setMounted(false),
      reducedMotion ? 0 : 320,
    );

    return () => window.clearTimeout(timeout);
  }, [visible]);

  if (!mounted) return null;

  return (
    <div
      className={
        "pondota-splash fixed inset-0 z-[120] flex min-h-dvh items-center justify-center bg-background px-6 " +
        (visible ? "pondota-splash-visible" : "pondota-splash-hidden")
      }
      role="status"
      aria-live="polite"
      aria-label="Getting things ready"
      aria-hidden={!visible}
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
