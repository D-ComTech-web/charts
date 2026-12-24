import { describe, expect, it } from "vitest";
import type { Drawing, DrawingMap } from "@/store/chart";
import { buildDrawingRows, buildLayoutRows, drawingContextsToDelete, drawingRowId, layoutIdsToDelete, mergeRemoteDrawings, splitContextKey } from "./drawing-sync";

function drawing(id: string, price = 100): Drawing {
  return {
    id,
    kind: "horizontal",
    points: [{ time: 1_700_000_000, price }],
    color: "#0072f5",
    width: 1.4,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("mergeRemoteDrawings", () => {
  const local: DrawingMap = { "binance:BTCUSDT:1h": [drawing("local-1")], "yahoo:AAPL:1d": [drawing("local-2")] };
  const stamps = { "binance:BTCUSDT:1h": 2000, "yahoo:AAPL:1d": 5000 };

  it("adopts remote contexts that are newer and keeps newer local ones", () => {
    const result = mergeRemoteDrawings(local, stamps, {
      "binance:BTCUSDT:1h": { drawings: [drawing("remote-1", 120)], updatedAt: 3000 },
      "yahoo:AAPL:1d": { drawings: [drawing("remote-2", 999)], updatedAt: 4000 },
    });
    expect(result.changed).toBe(true);
    expect(result.adoptedKeys).toEqual(["binance:BTCUSDT:1h"]);
    expect(result.drawings["binance:BTCUSDT:1h"]![0]!.id).toBe("remote-1");
    expect(result.drawings["yahoo:AAPL:1d"]![0]!.id).toBe("local-2");
    expect(result.updatedAt["binance:BTCUSDT:1h"]).toBe(3000);
    expect(result.updatedAt["yahoo:AAPL:1d"]).toBe(5000);
  });

  it("keeps local-only contexts and adopts remote-only contexts", () => {
    const result = mergeRemoteDrawings(local, stamps, {
      "demo:DEMO-BTC:15m": { drawings: [drawing("remote-3")], updatedAt: 100 },
    });
    expect(result.drawings["yahoo:AAPL:1d"]).toEqual(local["yahoo:AAPL:1d"]);
    expect(result.drawings["demo:DEMO-BTC:15m"]).toHaveLength(1);
    expect(result.changed).toBe(true);
  });

  it("treats newer remote empty lists as a clear", () => {
    const result = mergeRemoteDrawings(local, stamps, { "binance:BTCUSDT:1h": { drawings: [], updatedAt: 9000 } });
    expect(result.changed).toBe(true);
    expect(result.drawings["binance:BTCUSDT:1h"]).toEqual([]);
    expect(result.updatedAt["binance:BTCUSDT:1h"]).toBe(9000);
  });

  it("is a no-op when remote is older or identical", () => {
    const result = mergeRemoteDrawings(local, stamps, {
      "binance:BTCUSDT:1h": { drawings: [drawing("old")], updatedAt: 1000 },
      "yahoo:AAPL:1d": { drawings: [drawing("local-2")], updatedAt: 6000 },
    });
    expect(result.changed).toBe(false);
    expect(result.adoptedKeys).toEqual([]);
    expect(result.drawings["binance:BTCUSDT:1h"]![0]!.id).toBe("local-1");
  });
});

describe("buildDrawingRows", () => {
  const drawings: DrawingMap = {
    "binance:BTCUSDT:1h": [drawing("a")],
    "binance:ETHUSDT:15m": [],
    "yahoo:AAPL:1d": [drawing("b")],
  };
  const stamps = { "binance:BTCUSDT:1h": 1000, "binance:ETHUSDT:15m": 2000, "yahoo:AAPL:1d": 3000 };
  const now = 10_000;

  it("builds one row per context with parsed provider, symbol and timeframe", () => {
    const rows = buildDrawingRows("user-1", drawings, stamps, undefined, now);
    expect(rows.map((r) => r.context_key)).toEqual(["binance:BTCUSDT:1h", "binance:ETHUSDT:15m", "yahoo:AAPL:1d"]);
    expect(rows[0]).toMatchObject({ provider: "binance", symbol: "BTCUSDT", timeframe: "1h", id: drawingRowId("user-1", "binance:BTCUSDT:1h") });
    expect(rows[1]!.data).toEqual([]);
    expect(rows[2]!.updated_at).toBe(new Date(3000).toISOString());
    expect(splitContextKey("yahoo:EURUSD=X:4h")).toEqual({ provider: "yahoo", symbol: "EURUSD=X", timeframe: "4h" });
  });

  it("skips contexts unchanged since the last successful push", () => {
    const rows = buildDrawingRows("user-1", drawings, stamps, { "binance:BTCUSDT:1h": 1000, "binance:ETHUSDT:15m": 1500 }, now);
    expect(rows.map((r) => r.context_key)).toEqual(["binance:ETHUSDT:15m", "yahoo:AAPL:1d"]);
  });

  it("skips contexts with no stamp and no drawings", () => {
    const rows = buildDrawingRows("user-1", { "binance:BTCUSDT:1h": [] }, {}, undefined, now);
    expect(rows).toEqual([]);
  });
});

describe("drawingContextsToDelete", () => {
  it("deletes only contexts cleared locally and never remote-only contexts", () => {
    const local: DrawingMap = { "binance:BTCUSDT:1h": [], "yahoo:AAPL:1d": [drawing("a")] };
    expect(drawingContextsToDelete(["binance:BTCUSDT:1h", "yahoo:AAPL:1d", "demo:DEMO-BTC:15m"], local)).toEqual(["binance:BTCUSDT:1h"]);
  });
});

describe("layout push helpers", () => {
  it("maps layouts to rows and finds removed ids", () => {
    const rows = buildLayoutRows("u1", [{ id: "l1", name: "Main", savedAt: "2026-01-01T00:00:00.000Z", config: { layout: 1 } }]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "l1", user_id: "u1", name: "Main", saved_at: "2026-01-01T00:00:00.000Z" });
    expect(layoutIdsToDelete([{ id: "l1" }], ["l1", "l2", "l3"])).toEqual(["l2", "l3"]);
  });
});
