"use client";

type SnapshotFn = () => Promise<Blob | null>;

export interface ChartControls {
  zoomIn: () => void;
  zoomOut: () => void;
  fitContent: () => void;
  goToLatest: () => void;
}

const registry = new Map<number, SnapshotFn>();
const controls = new Map<number, ChartControls>();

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

/** Charts register viewport controls keyed by slot index for toolbar buttons and shortcuts. */
export function registerChartControls(index: number, ctrl: ChartControls): () => void {
  controls.set(index, ctrl);
  return () => {
    if (controls.get(index) === ctrl) controls.delete(index);
  };
}

export function getChartControls(index: number): ChartControls | null {
  return controls.get(index) ?? null;
}
