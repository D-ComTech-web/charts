"use client";

type SnapshotFn = () => Promise<Blob | null>;

const registry = new Map<number, SnapshotFn>();

/** Charts register a snapshot function keyed by slot index so the page toolbar can export PNGs. */
export function registerChartSnapshot(index: number, fn: SnapshotFn): () => void {
  registry.set(index, fn);
  return () => {
    if (registry.get(index) === fn) registry.delete(index);
  };
}

export async function takeChartSnapshot(index: number): Promise<Blob | null> {
  const fn = registry.get(index);
  return fn ? fn() : null;
}
