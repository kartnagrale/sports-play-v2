"use client";

import { Maximize, Minimize } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const labels = { light: "Light", dark: "Dark", gold: "Gold & Black" };
export type ViewerTheme = keyof typeof labels;

export function useAuctionFullscreen(enabled: boolean) {
  const [mode, setMode] = useState<"native" | "page" | null>(null);
  const [pending, setPending] = useState(false);
  const mounted = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    mounted.current = true;
    const root = document.documentElement;
    const sync = () => {
      if (document.fullscreenElement !== root) setMode(current => current === "native" ? null : current);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMode(current => current === "page" ? null : current);
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("keydown", escape);
    return () => {
      mounted.current = false;
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("keydown", escape);
      if (document.fullscreenElement === root) void document.exitFullscreen().catch(() => {});
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !mode) return;
    document.documentElement.classList.add("auction-expanded");
    return () => document.documentElement.classList.remove("auction-expanded");
  }, [enabled, mode]);

  async function toggle() {
    const root = document.documentElement;
    if (mode === "page") { setMode(null); return; }
    if (pending) return;
    setPending(true);
    try {
      if (mode === "native") {
        if (document.fullscreenElement === root) await document.exitFullscreen();
        setMode(null);
      } else {
        // Fullscreen the document so body portals such as the sale celebration stay visible.
        if (!root.requestFullscreen || !document.fullscreenEnabled) {
          setMode("page");
          return;
        }
        await root.requestFullscreen();
        if (mounted.current && document.fullscreenElement === root) setMode("native");
        else if (document.fullscreenElement === root) await document.exitFullscreen();
      }
    } catch {
      if (!mode && mounted.current) setMode("page");
    } finally {
      if (mounted.current) setPending(false);
    }
  }

  return { expanded: enabled && mode !== null, pending, toggle };
}

export function ViewerTools({theme, change, fullscreen}: {
  theme: ViewerTheme;
  change: (theme: ViewerTheme) => void;
  fullscreen: ReturnType<typeof useAuctionFullscreen>;
}) {
  const { expanded, pending, toggle } = fullscreen;
  return <div className="viewer-tools">
    <label htmlFor="viewer-auction-theme">Viewer theme</label>
    <select id="viewer-auction-theme" value={theme} onChange={e => change(e.target.value as ViewerTheme)}>
      {Object.entries(labels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <button type="button" onClick={toggle} aria-pressed={expanded} disabled={pending}>
      {expanded ? <Minimize size={17}/> : <Maximize size={17}/>}
      {expanded ? "Exit fullscreen" : "Fullscreen"}
    </button>
  </div>;
}
