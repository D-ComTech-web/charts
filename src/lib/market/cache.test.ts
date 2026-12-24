import { beforeEach, describe, expect, it, vi } from "vitest";
import { cached, clearCache } from "./cache";
import { ProviderRateLimitError, ProviderRateLimiter } from "./rate-limit";

describe("market cache", () => {
  beforeEach(() => clearCache());

  it("caches results for the TTL", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1000);
      const fn = vi.fn(async () => 42);
      expect(await cached("k", 1000, fn)).toBe(42);
      expect(await cached("k", 1000, fn)).toBe(42);
      expect(fn).toHaveBeenCalledTimes(1);
      vi.setSystemTime(2001);
      await cached("k", 1000, fn);
      expect(fn).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("deduplicates concurrent in-flight requests", async () => {
    let resolve!: (v: string) => void;
    const fn = vi.fn(() => new Promise<string>((r) => (resolve = r)));
    const a = cached("inflight", 1000, fn);
    const b = cached("inflight", 1000, fn);
    expect(fn).toHaveBeenCalledTimes(1);
    resolve("ok");
    expect(await Promise.all([a, b])).toEqual(["ok", "ok"]);
  });

  it("does not cache rejected promises", async () => {
    let calls = 0;
    const fn = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error("boom");
      return "recovered";
    });
    await expect(cached("fail", 1000, fn)).rejects.toThrow("boom");
    await expect(cached("fail", 1000, fn)).resolves.toBe("recovered");
  });
});

describe("ProviderRateLimiter", () => {
  it("serializes requests and enforces the sliding window", async () => {
    let now = 0;
    const slept: number[] = [];
    const limiter = new ProviderRateLimiter({
      requestsPerMinute: 2,
      now: () => now,
      sleep: async (ms) => {
        slept.push(ms);
        now += ms;
      },
      maxWaitMs: 120_000,
    });
    const order: number[] = [];
    const run = (n: number) => limiter.run(async () => { order.push(n); return n; });
    await Promise.all([run(1), run(2), run(3)]);
    expect(order).toEqual([1, 2, 3]);
    expect(slept.length).toBeGreaterThan(0);
    expect(slept[0]).toBeGreaterThan(0);
  });

  it("fails fast with a retry hint when the wait exceeds maxWaitMs", async () => {
    let now = 0;
    const limiter = new ProviderRateLimiter({
      requestsPerMinute: 1,
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
      maxWaitMs: 1000,
    });
    await limiter.run(async () => 1);
    await expect(limiter.run(async () => 2)).rejects.toBeInstanceOf(ProviderRateLimitError);
  });
});
