import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  allProviderHealth,
  connectionStateForErrorCode,
  providerHealthSnapshot,
  recordProviderFailure,
  recordProviderStreamState,
  recordProviderSubscription,
  recordProviderSuccess,
  recordProviderTick,
  resetProviderHealth,
} from "./health";

const originalEnv = { ...process.env };

beforeEach(() => {
  resetProviderHealth();
  delete process.env.OANDA_API_TOKEN;
  delete process.env.OANDA_ACCOUNT_ID;
  delete process.env.OANDA_ENVIRONMENT;
});

afterEach(() => {
  process.env = { ...originalEnv };
});

function configureOanda() {
  process.env.OANDA_API_TOKEN = "t";
  process.env.OANDA_ACCOUNT_ID = "a";
  process.env.OANDA_ENVIRONMENT = "practice";
}

describe("provider health monitor", () => {
  it("reports a configured provider as connected only after a successful update", () => {
    configureOanda();
    expect(providerHealthSnapshot("oanda", 1000).state).toBe("connecting");
    recordProviderSuccess("oanda", { latencyMs: 120, tickAtMs: 900, now: 1000 });
    const snap = providerHealthSnapshot("oanda", 1100);
    expect(snap.state).toBe("connected");
    expect(snap.lastSuccessAt).toBe(1000);
    expect(snap.lastReceivedAt).toBe(1000);
    expect(snap.lastTickAt).toBe(900);
    expect(snap.lastLatencyMs).toBe(120);
    expect(snap.avgLatencyMs).toBe(120);
    expect(snap.lastTickIso).toBe(new Date(900).toISOString());
  });

  it("never labels delayed or stale data as connected", () => {
    recordProviderSuccess("fxcm", { now: 1000 });
    expect(providerHealthSnapshot("fxcm", 1100).state).toBe("delayed");
    // A live provider whose last update is older than the stale window is reported STALE.
    configureOanda();
    recordProviderSuccess("oanda", { now: 1000 });
    recordProviderSubscription("oanda", 1);
    recordProviderStreamState("oanda", "connected", { now: 1000 });
    const stale = providerHealthSnapshot("oanda", 1000 + 10 * 60_000);
    expect(stale.state).toBe("stale");
    expect(stale.stale).toBe(true);
  });

  it("tracks failures, rate limits, authentication and subscription errors", () => {
    configureOanda();
    recordProviderFailure("oanda", { code: "rate_limited", message: "429" });
    expect(providerHealthSnapshot("oanda").state).toBe("rate_limited");
    expect(providerHealthSnapshot("oanda").rateLimited).toBe(1);
    recordProviderFailure("oanda", { code: "authentication_error", message: "401" });
    expect(providerHealthSnapshot("oanda").state).toBe("authentication_error");
    expect(providerHealthSnapshot("oanda").apiFailures).toBe(2);
    recordProviderStreamState("oanda", "subscription_error", { error: "limit" });
    expect(providerHealthSnapshot("oanda").state).toBe("subscription_error");
  });

  it("tracks reconnects, subscriptions and live ticks", () => {
    configureOanda();
    recordProviderStreamState("oanda", "reconnecting", { error: "socket closed" });
    recordProviderStreamState("oanda", "reconnecting", { error: "socket closed" });
    expect(providerHealthSnapshot("oanda").reconnectAttempts).toBe(2);
    recordProviderSubscription("oanda", 1);
    recordProviderSubscription("oanda", 1);
    expect(providerHealthSnapshot("oanda").activeSubscriptions).toBe(2);
    recordProviderSubscription("oanda", -1);
    recordProviderSubscription("oanda", -5);
    expect(providerHealthSnapshot("oanda").activeSubscriptions).toBe(0);
    recordProviderTick("oanda", { tickAtMs: 5000, now: 6000 });
    const snap = providerHealthSnapshot("oanda", 6100);
    expect(snap.state).toBe("connected");
    expect(snap.lastTickAt).toBe(5000);
    expect(snap.lastReceivedAt).toBe(6000);
  });

  it("reports not_configured when credentials are missing and never marks DEMO live", () => {
    expect(providerHealthSnapshot("oanda").state).toBe("not_configured");
    expect(providerHealthSnapshot("deriv").configured).toBe(true);
    expect(providerHealthSnapshot("demo").state).not.toBe("connected");
    expect(allProviderHealth().length).toBe(7);
  });

  it("maps provider error codes to client connection states", () => {
    expect(connectionStateForErrorCode("authentication_error")).toBe("auth_error");
    expect(connectionStateForErrorCode("rate_limited")).toBe("rate_limited");
    expect(connectionStateForErrorCode("subscription_error")).toBe("subscription_error");
    expect(connectionStateForErrorCode("provider_error")).toBeNull();
  });
});
