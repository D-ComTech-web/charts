export interface RateLimiterOptions {
  /** Sliding window capacity in requests per minute. */
  requestsPerMinute: number;
  /** Maximum time a caller will wait for a slot before failing with a rate-limit error. */
  maxWaitMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export class ProviderRateLimitError extends Error {
  retryAfterMs: number;
  constructor(message: string, retryAfterMs: number) {
    super(message);
    this.name = "ProviderRateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

const WINDOW_MS = 60_000;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Sliding-window limiter for outbound provider requests.
 * Calls are serialized so concurrent requests cannot exceed the configured quota.
 */
export class ProviderRateLimiter {
  private readonly limit: number;
  private readonly maxWaitMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private timestamps: number[] = [];
  private chain: Promise<void> = Promise.resolve();

  constructor(options: RateLimiterOptions) {
    this.limit = Math.max(1, Math.floor(options.requestsPerMinute));
    this.maxWaitMs = options.maxWaitMs ?? 10_000;
    this.now = options.now ?? (() => Date.now());
    this.sleep = options.sleep ?? defaultSleep;
  }

  private prune(now: number): void {
    while (this.timestamps.length > 0 && this.timestamps[0]! <= now - WINDOW_MS) this.timestamps.shift();
  }

  private async acquire(): Promise<void> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const now = this.now();
      this.prune(now);
      if (this.timestamps.length < this.limit) {
        this.timestamps.push(now);
        return;
      }
      const waitMs = Math.max(1, this.timestamps[0]! + WINDOW_MS - now);
      if (waitMs > this.maxWaitMs) {
        throw new ProviderRateLimitError(`Provider rate limit reached (${this.limit} requests/min). Try again shortly.`, waitMs);
      }
      await this.sleep(waitMs);
    }
    const now = this.now();
    this.prune(now);
    const waitMs = this.timestamps.length > 0 ? Math.max(1, this.timestamps[0]! + WINDOW_MS - now) : 1000;
    throw new ProviderRateLimitError(`Provider rate limit reached (${this.limit} requests/min). Try again shortly.`, waitMs);
  }

  /** Wait for a slot (or fail fast when the wait exceeds maxWaitMs), then run the task. */
  async run<T>(task: () => Promise<T>): Promise<T> {
    const ready = this.chain.then(() => this.acquire());
    this.chain = ready.then(
      () => undefined,
      () => undefined,
    );
    await ready;
    return task();
  }
}
