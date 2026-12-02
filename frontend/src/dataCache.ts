import type { SearchBairro, SearchBuilding } from './components/SearchBox';
import { authHeaders } from './session';

export type Stats = {
  total: number;
  by_tipo: Record<string, number>;
  by_bairro: Record<string, number>;
  area_total_m2?: number | null;
  area_media_m2?: number | null;
};

export type SearchResponse = {
  buildings: SearchBuilding[];
  bairros: SearchBairro[];
};

export type GeoJsonFeature = {
  type: 'Feature';
  id?: string | number;
  geometry: { type: string; coordinates: any };
  properties: Record<string, any>;
};

class LruCache<T> {
  private readonly store = new Map<string, T>();
  private readonly inflight = new Map<string, Promise<T>>();
  private readonly maxEntries: number;
  private epoch = 0;

  constructor(maxEntries: number) {
    this.maxEntries = maxEntries;
  }

  peek(key: string): T | null {
    if (!this.store.has(key)) return null;
    const value = this.store.get(key) as T;
    this.store.delete(key);
    this.store.set(key, value);
    return value;
  }

  private set(key: string, value: T) {
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, value);
    if (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
  }

  fetch(key: string, url: string, signal?: AbortSignal): Promise<T> {
    const cached = this.peek(key);
    if (cached !== null) return Promise.resolve(cached);

    let pending = this.inflight.get(key);
    if (!pending) {
      const reqEpoch = this.epoch;
      pending = fetch(url, { headers: { ...authHeaders() } })
        .then(async (response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return (await response.json()) as T;
        })
        .then((data) => {
          if (reqEpoch === this.epoch) this.set(key, data);
          return data;
        })
        .finally(() => {
          if (reqEpoch === this.epoch) this.inflight.delete(key);
        });
      this.inflight.set(key, pending);
    }
    return raceWithSignal(pending, signal);
  }

  clear() {
    this.epoch += 1;
    this.store.clear();
    this.inflight.clear();
  }
}

function raceWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

const statsCache = new LruCache<Stats>(64);
const buildingCache = new LruCache<GeoJsonFeature>(128);
const searchCache = new LruCache<SearchResponse>(64);

let reportPrefetched = false;

export function prefetchReportChunk() {
  if (reportPrefetched) return;
  reportPrefetched = true;
  void import('./Report');
}

export function peekStats(apiUrl: string, query: string): Stats | null {
  return statsCache.peek(`${apiUrl}|${query}`);
}

export function getStats(apiUrl: string, query: string, signal?: AbortSignal): Promise<Stats> {
  const qs = query ? `?${query}` : '';
  return statsCache.fetch(`${apiUrl}|${query}`, `${apiUrl}/api/stats${qs}`, signal);
}

export function prefetchBaseStats(apiUrl: string) {
  if (peekStats(apiUrl, '')) return;
  void getStats(apiUrl, '').catch(() => {});
}

export function peekBuildingDetail(apiUrl: string, id: string): GeoJsonFeature | null {
  return buildingCache.peek(`${apiUrl}|${id}`);
}

export function getBuildingDetail(
  apiUrl: string,
  id: string,
  signal?: AbortSignal,
): Promise<GeoJsonFeature> {
  return buildingCache.fetch(
    `${apiUrl}|${id}`,
    `${apiUrl}/api/buildings/${encodeURIComponent(id)}`,
    signal,
  );
}

export function peekSearchResults(apiUrl: string, query: string): SearchResponse | null {
  return searchCache.peek(`${apiUrl}|${query}`);
}

export function getSearchResults(
  apiUrl: string,
  query: string,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const qs = new URLSearchParams({ q: query, limit: '8' }).toString();
  return searchCache.fetch(`${apiUrl}|${query}`, `${apiUrl}/api/search?${qs}`, signal);
}

export function clearDataCaches() {
  statsCache.clear();
  buildingCache.clear();
  searchCache.clear();
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/** Executa tarefas secundárias no tempo ocioso da main thread, com fallback para timer. */
export function scheduleIdle(fn: () => void, timeoutMs = 400): () => void {
  const win = window as IdleWindow;
  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(fn, { timeout: timeoutMs });
    return () => win.cancelIdleCallback?.(id);
  }
  const timer = window.setTimeout(fn, Math.min(timeoutMs, 120));
  return () => window.clearTimeout(timer);
}
