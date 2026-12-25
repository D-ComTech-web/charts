"use client";

import { useEffect, useRef } from "react";

/** Decorative looping candlestick video behind the hero copy. */
export function HeroBackdrop() {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncPlayback = () => {
      if (reducedMotion.matches) {
        video.pause();
      } else {
        void video.play().catch(() => {});
      }
    };

    syncPlayback();
    reducedMotion.addEventListener("change", syncPlayback);
    return () => reducedMotion.removeEventListener("change", syncPlayback);
  }, []);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 h-[clamp(600px,64vw,920px)] overflow-hidden"
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/landing/hero-bg-poster.jpg')" }}
      >
        <video
          ref={videoRef}
          className="h-full w-full object-cover brightness-105 opacity-80"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/landing/hero-bg-poster.jpg"
          tabIndex={-1}
        >
          <source src="/landing/hero-bg.mp4" type="video/mp4" />
        </video>
      </div>

      <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-bg via-bg/45 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-bg via-bg/75 to-transparent" />
      <div className="absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-bg to-transparent" />
      <div className="absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-bg to-transparent" />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 86% at 50% 50%, color-mix(in srgb, var(--c-bg) 84%, transparent), transparent 78%)",
        }}
      />
    </div>
  );
}
