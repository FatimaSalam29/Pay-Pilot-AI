/**
 * In-memory sliding window rate limiter for API endpoints.
 */

interface RateLimitRecord {
  timestamps: number[];
}

const rateLimitMap = new Map<string, RateLimitRecord>();

// Clean up expired records every 5 minutes (unref so it doesn't block process exit)
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  rateLimitMap.forEach((record, key) => {
    record.timestamps = record.timestamps.filter((t: number) => now - t < 60000);
    if (record.timestamps.length === 0) {
      rateLimitMap.delete(key);
    }
  });
}, 300000);

if (cleanupTimer.unref) {
  cleanupTimer.unref();
}

export function checkRateLimit(
  identifier: string,
  maxRequests: number = 20,
  windowMs: number = 60000
): { allowed: boolean; remaining: number } {
  const now = Date.now();
  let record = rateLimitMap.get(identifier);

  if (!record) {
    record = { timestamps: [] };
    rateLimitMap.set(identifier, record);
  }

  // Filter timestamps within sliding window
  record.timestamps = record.timestamps.filter((t: number) => now - t < windowMs);

  if (record.timestamps.length >= maxRequests) {
    return { allowed: false, remaining: 0 };
  }

  record.timestamps.push(now);
  return {
    allowed: true,
    remaining: maxRequests - record.timestamps.length,
  };
}
