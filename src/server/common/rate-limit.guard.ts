import { Injectable } from '@nestjs/common';
import { TooManyRequestsException } from './http-exception.filter';

const GLOBAL_STORE_KEY = '__zyroAuthRateLimitStore';

export interface RateLimitOptions {
  max: number;
  windowMs: number;
  message?: string;
}

function getStore(): Map<string, number[]> {
  const g = globalThis as Record<string, any>;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = new Map<string, number[]>();
  }
  return g[GLOBAL_STORE_KEY] as Map<string, number[]>;
}

export class RateLimitGuard {
  /**
   * Sliding-window rate limiter guard.
   */
  consume(bucket: string, key: string, { max, windowMs, message }: RateLimitOptions): void {
    const store = getStore();
    const now = Date.now();
    const compositeKey = `${bucket}:${key}`;
    const existing = store.get(compositeKey) || [];
    const recent = existing.filter((ts) => now - ts < windowMs);

    if (recent.length >= max) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      store.set(compositeKey, recent);
      throw new TooManyRequestsException(
        message || `Too many attempts. Please wait ${retryAfterSeconds}s and try again.`,
        retryAfterSeconds
      );
    }

    recent.push(now);
    store.set(compositeKey, recent);

    if (store.size > 5000) {
      for (const [k, list] of store.entries()) {
        if (!list.length || now - list[list.length - 1] > 3600000) {
          store.delete(k);
        }
      }
    }
  }
}

Injectable()(RateLimitGuard);
