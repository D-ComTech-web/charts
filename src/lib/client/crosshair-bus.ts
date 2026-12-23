"use client";

type CrosshairListener = (sourceId: string, time: number | null) => void;

const listeners = new Set<CrosshairListener>();

/** Lightweight pub/sub so layout slots can mirror each other's crosshair without prop drilling. */
export function publishCrosshair(sourceId: string, time: number | null) {
  for (const listener of listeners) {
    try {
      listener(sourceId, time);
    } catch {
      /* ignore listener errors */
    }
  }
}

export function subscribeCrosshair(listener: CrosshairListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
