import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { MarketStatusBadge, formatFeedTime, statusDotClass } from "./market-status-badge";
import type { ConnectionState } from "@/lib/types";

const render = (state: ConnectionState, extra: Partial<Parameters<typeof MarketStatusBadge>[0]> = {}) =>
  renderToString(<MarketStatusBadge state={state} provider="binance" lastUpdate={Date.UTC(2024, 0, 15, 12, 34, 56)} {...extra} />);

describe("MarketStatusBadge", () => {
  it("shows LIVE only for a connected live stream", () => {
    const html = render("live");
    expect(html).toContain("LIVE");
    expect(html).toContain("Binance");
    expect(html).toContain("data-market-state=\"live\"");
    expect(html).toContain("Last update");
  });

  it("labels polling, delayed and DEMO feeds honestly and never as LIVE", () => {
    const polling = render("polling");
    expect(polling).toContain("POLLING");
    expect(polling).not.toContain(">LIVE<");

    const delayed = render("delayed", { provider: "yahoo" });
    expect(delayed).toContain("DELAYED");
    expect(delayed).toContain("Yahoo Finance");
    expect(delayed).not.toContain(">LIVE<");

    const demo = render("demo", { provider: "demo" });
    expect(demo).toContain("DEMO");
    expect(demo).not.toContain(">LIVE<");
  });

  it("renders connecting, reconnecting, stale, degraded, offline and not configured states", () => {
    expect(render("connecting")).toContain("CONNECTING");
    expect(render("reconnecting")).toContain("RECONNECTING");
    expect(render("stale")).toContain("STALE");
    expect(render("degraded")).toContain("DEGRADED");
    expect(render("offline")).toContain("OFFLINE");
    const nc = render("not_configured", { provider: "twelvedata" });
    expect(nc).toContain("NOT CONFIGURED");
    expect(nc).toContain("Twelve Data");
  });

  it("hides the timestamp when showTime is false and supports a custom provider label", () => {
    const html = render("live", { showTime: false, providerLabel: "Twelve Data" });
    expect(html).toContain("Twelve Data");
    expect(html).not.toContain("· 12:34:56");
  });

  it("formats feed timestamps and maps state colours", () => {
    expect(formatFeedTime(null)).toBe("");
    expect(formatFeedTime(Date.UTC(2024, 0, 15, 12, 34, 56))).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(statusDotClass("live")).toContain("bg-up");
    expect(statusDotClass("delayed")).toContain("bg-warn");
    expect(statusDotClass("demo")).toContain("bg-purple");
    expect(statusDotClass("offline")).toContain("bg-down");
  });
});
