import { describe, expect, it } from "vitest";
import { marketStatusFor } from "./market-hours";

describe("marketStatusFor", () => {
  it("treats crypto and synthetic indices as 24/7", () => {
    const sunday = new Date("2024-01-14T03:00:00Z");
    expect(marketStatusFor("crypto", sunday).open).toBe(true);
    expect(marketStatusFor("synthetic", sunday).open).toBe(true);
  });

  it("closes forex on the weekend and opens it during the week", () => {
    expect(marketStatusFor("forex", new Date("2024-01-13T12:00:00Z")).open).toBe(false); // Saturday
    expect(marketStatusFor("forex", new Date("2024-01-14T12:00:00Z")).open).toBe(false); // Sunday before 22:00 UTC
    expect(marketStatusFor("forex", new Date("2024-01-14T22:30:00Z")).open).toBe(true);
    expect(marketStatusFor("forex", new Date("2024-01-17T12:00:00Z")).open).toBe(true);
    expect(marketStatusFor("forex", new Date("2024-01-19T22:30:00Z")).open).toBe(false); // Friday after close
  });

  it("uses US equity hours in New York time for stocks and indices", () => {
    // Wednesday 15:00 UTC = 10:00 EST → open
    expect(marketStatusFor("stocks", new Date("2024-01-17T15:00:00Z")).open).toBe(true);
    // Wednesday 13:00 UTC = 08:00 EST → closed
    expect(marketStatusFor("stocks", new Date("2024-01-17T13:00:00Z")).open).toBe(false);
    // Wednesday 21:30 UTC = 16:30 EST → closed
    expect(marketStatusFor("indices", new Date("2024-01-17T21:30:00Z")).open).toBe(false);
    // Saturday → closed
    expect(marketStatusFor("indices", new Date("2024-01-13T16:00:00Z")).open).toBe(false);
    // Summer DST: Wednesday 14:00 UTC = 10:00 EDT → open
    expect(marketStatusFor("stocks", new Date("2024-07-17T14:00:00Z")).open).toBe(true);
  });

  it("marks futures as closed during the daily break and weekend", () => {
    expect(marketStatusFor("commodities", new Date("2024-01-17T15:00:00Z")).open).toBe(true);
    expect(marketStatusFor("commodities", new Date("2024-01-17T21:30:00Z")).open).toBe(false);
    expect(marketStatusFor("commodities", new Date("2024-01-13T15:00:00Z")).open).toBe(false);
  });

  it("returns an ISO timestamp and a human session label", () => {
    const s = marketStatusFor("crypto", new Date("2024-01-14T03:00:00Z"));
    expect(s.checkedAt).toBe("2024-01-14T03:00:00.000Z");
    expect(s.session.length).toBeGreaterThan(0);
    expect(s.note.length).toBeGreaterThan(0);
  });
});
