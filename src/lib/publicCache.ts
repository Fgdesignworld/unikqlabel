/**
 * Lightweight in-memory + sessionStorage Stale-While-Revalidate cache
 * and in-flight request deduplicator for read-only public storefront endpoints.
 * Never used for admin writes, cart stock reservations, or checkout validation.
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const MEMORY_CACHE = new Map<string, CacheEntry<unknown>>();
const IN_FLIGHT = new Map<string, Promise<unknown>>();
const STORAGE_PREFIX = 'dl_pub_cache_v1:';
const DEFAULT_STALE_TTL_MS = 120_000; // 2 minutes for instant UI hydration

export function peekPublicCache<T>(key: string, maxAgeMs = DEFAULT_STALE_TTL_MS): T | null {
  const now = Date.now();
  const mem = MEMORY_CACHE.get(key);
  if (mem && now - mem.timestamp <= maxAgeMs) {
    return mem.data as T;
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_PREFIX + key);
      if (raw) {
        const parsed = JSON.parse(raw) as CacheEntry<T>;
        if (parsed && typeof parsed.timestamp === 'number' && now - parsed.timestamp <= maxAgeMs) {
          MEMORY_CACHE.set(key, parsed);
          return parsed.data;
        }
      }
    } catch {
      // Ignore storage quota / private mode errors
    }
  }
  return null;
}

export function setPublicCache<T>(key: string, data: T): void {
  const entry: CacheEntry<T> = { data, timestamp: Date.now() };
  MEMORY_CACHE.set(key, entry);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }
}

export function fetchDedupedPublic<T>(
  key: string,
  fetcher: () => Promise<T>,
  freshWindowMs = 8_000
): Promise<T> {
  const fresh = peekPublicCache<T>(key, freshWindowMs);
  if (fresh !== null) {
    return Promise.resolve(fresh);
  }

  const existing = IN_FLIGHT.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const promise = fetcher()
    .then((result) => {
      setPublicCache(key, result);
      return result;
    })
    .finally(() => {
      IN_FLIGHT.delete(key);
    });

  IN_FLIGHT.set(key, promise);
  return promise;
}

export function invalidatePublicCache(prefix?: string): void {
  for (const key of Array.from(MEMORY_CACHE.keys())) {
    if (!prefix || key.startsWith(prefix)) {
      MEMORY_CACHE.delete(key);
    }
  }
  if (typeof window !== 'undefined') {
    try {
      for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
        const k = window.sessionStorage.key(i);
        if (!k || !k.startsWith(STORAGE_PREFIX)) continue;
        const shortKey = k.slice(STORAGE_PREFIX.length);
        if (!prefix || shortKey.startsWith(prefix)) {
          window.sessionStorage.removeItem(k);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
}
