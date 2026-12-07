const TIMESTAMP_KEYS = new Set([
  'questionStartedAt',
  'revealStartedAt',
  'turnStartedAt',
  'phaseStartedAt',
  'roundStartedAt',
  'roundEndsAt',
  'spinStartedAt',
  'submittedAt',
  'answeredAt',
  'openedAt',
  'finishedAt',
  'startedAt',
  'endsAt',
]);

const MIN_EPOCH_MS = 1_000_000_000_000;

let clockOffsetMs = 0;
let syncPromise: Promise<number> | null = null;

export function getClockOffsetMs(): number {
  return clockOffsetMs;
}

export function syncedNow(): number {
  return Date.now() + clockOffsetMs;
}

/**
 * Sunucu zamanıyla cihaz saati arasındaki farkı (RTT/2 düzeltmeli) ölçer.
 * Lokalde Cloudflare Functions yoksa sessizce 0 ms ofset ile devam eder.
 */
export function syncServerClock(): Promise<number> {
  if (syncPromise) return syncPromise;

  syncPromise = (async () => {
    try {
      const t0 = Date.now();
      const res = await fetch('/api/time', { cache: 'no-store' });
      const t1 = Date.now();
      if (!res.ok) {
        syncPromise = null;
        return clockOffsetMs;
      }

      const data = (await res.json()) as { now?: number };
      if (typeof data.now === 'number' && Number.isFinite(data.now)) {
        const estimatedServerNow = data.now + (t1 - t0) / 2;
        const measuredOffset = Math.round(estimatedServerNow - t1);
        clockOffsetMs = Math.abs(measuredOffset) < 300 ? 0 : measuredOffset;
      } else {
        syncPromise = null;
      }
    } catch {
      // Offline veya geçici ağ hatasında sonraki denemeye izin ver
      syncPromise = null;
    }
    return clockOffsetMs;
  })();

  return syncPromise;
}

function shiftTimestamps(value: unknown, delta: number, currentKey?: string): unknown {
  if (delta === 0 || value === null || value === undefined) return value;

  if (typeof value === 'number') {
    if (currentKey && TIMESTAMP_KEYS.has(currentKey) && value >= MIN_EPOCH_MS) {
      return value + delta;
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => shiftTimestamps(item, delta));
  }

  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      out[k] = shiftTimestamps(v, delta, k);
    }
    return out;
  }

  return value;
}

export function toServerTimestamps<T>(obj: T): T {
  return shiftTimestamps(obj, clockOffsetMs) as T;
}

export function toLocalTimestamps<T>(obj: T): T {
  return shiftTimestamps(obj, -clockOffsetMs) as T;
}

export function toServerTimestampValue(path: string, value: unknown): unknown {
  if (clockOffsetMs === 0) return value;
  const lastSegment = path.split('.').pop();
  if (
    typeof value === 'number' &&
    lastSegment &&
    TIMESTAMP_KEYS.has(lastSegment) &&
    value >= MIN_EPOCH_MS
  ) {
    return value + clockOffsetMs;
  }
  if (value && typeof value === 'object') {
    return shiftTimestamps(value, clockOffsetMs);
  }
  return value;
}