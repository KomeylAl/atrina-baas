/**
 * Fixed-window rate limiter.
 *
 * When REDIS_URL is set, every app instance shares the same counters.
 * Without Redis, or if Redis is unreachable, the limiter falls back to this
 * process so a local run and a Redis outage still enforce a ceiling.
 */

import Redis from "ioredis";
import { logger } from "@/lib/observability/logger";

type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();
const PRUNE_INTERVAL_MS = 5 * 60 * 1000;
let lastPruneAt = 0;
let redis: Redis | null = null;
let redisBroken = false;

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
  limit: number;
};

function prune() {
  const now = Date.now();
  if (now - lastPruneAt < PRUNE_INTERVAL_MS) return;
  lastPruneAt = now;
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number = 60_000,
  increment: boolean = true
): RateLimitResult {
  prune();
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  if (increment) bucket.count += 1;
  return {
    allowed: bucket.count <= limit,
    remaining: Math.max(0, limit - bucket.count),
    resetAtMs: bucket.resetAt,
    limit,
  };
}

function redisClient(): Redis | null {
  const url = process.env.REDIS_URL;
  if (!url || redisBroken) return null;
  if (!redis) {
    redis = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 1500,
      lazyConnect: true,
    });
    redis.on("error", () => {
      // The caller falls back to memory. Swallow so ioredis does not crash the process.
    });
  }
  return redis;
}

async function rateLimitRedis(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult | null> {
  const client = redisClient();
  if (!client) return null;
  try {
    if (client.status === "wait") await client.connect();
    const redisKey = `atrina:rl:${key}`;
    const count = await client.incr(redisKey);
    if (count === 1) await client.pexpire(redisKey, windowMs);
    const ttl = await client.pttl(redisKey);
    const resetAtMs = Date.now() + Math.max(0, ttl);
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAtMs,
      limit,
    };
  } catch (error) {
    redisBroken = true;
    logger.warn("redis rate limit unavailable; using process memory", {
      module: "rate-limit",
      errorMessage: error instanceof Error ? error.message : "redis error",
    });
    return null;
  }
}

function tooMany(result: RateLimitResult): Response {
  const retryAfterSec = Math.max(1, Math.ceil((result.resetAtMs - Date.now()) / 1000));
  return new Response(
    JSON.stringify({
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: `تعداد درخواست‌های شما بیش از حد مجاز است. لطفاً ${retryAfterSec} ثانیه دیگر تلاش کنید.`,
        retryAfter: retryAfterSec,
        limit: result.limit,
      },
    }),
    {
      status: 429,
      headers: {
        "content-type": "application/json",
        "retry-after": String(retryAfterSec),
        "x-ratelimit-limit": String(result.limit),
        "x-ratelimit-remaining": String(result.remaining),
        "x-ratelimit-reset": String(Math.floor(result.resetAtMs / 1000)),
      },
    }
  );
}

export async function checkRateLimitOrError(
  apiKeyHash: string,
  endpoint: string,
  limit: number = 100,
  windowMs: number = 60_000
): Promise<Response | null> {
  const key = `${apiKeyHash}:${endpoint}`;
  const shared = await rateLimitRedis(key, limit, windowMs);
  const result = shared ?? rateLimit(key, limit, windowMs, true);
  if (!result.allowed) return tooMany(result);
  return null;
}

export function resetRateLimits(): void {
  buckets.clear();
  redisBroken = false;
}
