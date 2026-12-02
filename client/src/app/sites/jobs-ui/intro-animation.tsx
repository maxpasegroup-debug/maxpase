"use client";

import { useEffect, useRef, useState } from "react";
import type { DotLottie } from "@lottiefiles/dotlottie-web";
import { reducedMotionQuery } from "@client/components/ui/view-motion";
import styles from "./landing.module.css";

export function IntroAnimation({ src, className }: { src: string; className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  useEffect(() => {
    const preference = window.matchMedia(reducedMotionQuery);
    let mounted = true;
    let player: DotLottie | undefined;

    async function updatePlayback() {
      if (preference.matches) {
        player?.destroy();
        player = undefined;
        setLoadedSrc(null);
        return;
      }
      const { DotLottie } = await import("@lottiefiles/dotlottie-web");
      if (!mounted || preference.matches || player || !canvas.current) return;
      DotLottie.setWasmUrl(new URL("@lottiefiles/dotlottie-web/dotlottie-player.wasm", import.meta.url).href);
      player = new DotLottie({
        canvas: canvas.current, src,
        autoplay: true, loop: true, useFrameInterpolation: false
      });
      player.addEventListener("load", () => setLoadedSrc(src));
    }

    function sync() {
      // The poster stays visible if the player cannot load.
      void updatePlayback().catch(() => {});
    }
    sync();
    preference.addEventListener("change", sync);
    return () => {
      mounted = false;
      preference.removeEventListener("change", sync);
      player?.destroy();
    };
  }, [src]);

  return <div className={`${styles.introAnimation} ${className}`} data-loaded={loadedSrc === src} aria-hidden="true">
    <canvas ref={canvas} />
  </div>;
}
